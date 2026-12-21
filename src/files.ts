import type Anthropic from "@anthropic-ai/sdk";
import { toFile } from "@anthropic-ai/sdk";
import { strFromU8, unzipSync } from "fflate";
import type { Env, StoredFile } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_MESSAGE_BYTES = 30 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 5;
export const MAX_FILES_PER_SESSION = 30;

/** Largest image that is shown to the model; bigger ones are only stored. */
const MAX_IMAGE_BYTES_FOR_MODEL = 5 * 1024 * 1024;
/** Text extracted from documents is cut after this many characters. */
const MAX_TEXT_CHARS = 60_000;

export class FileError extends Error {}

const TEXT_EXTENSIONS: Record<string, string> = {
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
};

const extension = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((value, i) => bytes[offset + i] === value);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

function decodeUtf8(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Works out the real file type from its content, not from what the browser claims. */
export function detectFile(name: string, bytes: Uint8Array): Pick<StoredFile, "kind" | "mime"> {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { kind: "image", mime: "image/jpeg" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: "image", mime: "image/png" };
  if (startsWith(bytes, ascii("GIF8"))) return { kind: "image", mime: "image/gif" };
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return { kind: "image", mime: "image/webp" };
  if (startsWith(bytes, ascii("%PDF-"))) return { kind: "pdf", mime: "application/pdf" };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && extension(name) === "docx") {
    return {
      kind: "docx",
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }
  const text = decodeUtf8(bytes);
  if (text !== null) {
    if (extension(name) === "svg" && /<svg[\s>]/i.test(text)) return { kind: "svg", mime: "image/svg+xml" };
    const mime = TEXT_EXTENSIONS[extension(name)];
    if (mime) return { kind: "text", mime };
  }
  throw new FileError("file_type");
}

const decodeEntities = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");

/** Plain text of a Word document (paragraphs, tabs and line breaks). */
function docxText(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (file) => file.name === "word/document.xml" });
  } catch {
    throw new FileError("file_type");
  }
  const xml = files["word/document.xml"];
  if (!xml) throw new FileError("file_type");
  return decodeEntities(
    strFromU8(xml)
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function textOf(file: StoredFile, bytes: Uint8Array): string {
  const text = file.kind === "docx" ? docxText(bytes) : (decodeUtf8(bytes) ?? "");
  return text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n\n[The rest of this file was cut off.]` : text;
}

const fileKey = (sessionId: string, fileId: string) => `file:${sessionId}:${fileId}`;

/** Deletes all stored files of a session, in KV and with the API. */
export async function deleteSessionFiles(env: Env, client: Anthropic | null, sessionId: string, files: StoredFile[]) {
  for (const file of files) {
    await env.NORDWAVE_KV.delete(fileKey(sessionId, file.id));
    if (client && file.apiFileId) {
      try {
        await client.files.delete(file.apiFileId);
      } catch {
        /* already gone */
      }
    }
  }
}

export async function readStoredFile(env: Env, sessionId: string, fileId: string) {
  return env.NORDWAVE_KV.getWithMetadata<{ name: string; mime: string }>(fileKey(sessionId, fileId), "arrayBuffer");
}

/** A file as the customer sent it, checked and ready to store. */
export interface IncomingFile {
  meta: StoredFile;
  bytes: Uint8Array;
}

/** Validates the uploaded files. Throws FileError with an error code for the browser. */
export async function validateUploads(uploads: File[]): Promise<IncomingFile[]> {
  if (uploads.length > MAX_FILES_PER_MESSAGE) throw new FileError("too_many_files");
  let total = 0;
  const result: IncomingFile[] = [];
  for (const upload of uploads) {
    if (upload.size === 0) throw new FileError("file_type");
    if (upload.size > MAX_FILE_BYTES) throw new FileError("file_too_large");
    total += upload.size;
    if (total > MAX_MESSAGE_BYTES) throw new FileError("file_too_large");
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const name = (upload.name || "file").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120);
    const { kind, mime } = detectFile(name, bytes);
    result.push({ meta: { id: crypto.randomUUID(), name, kind, mime, size: bytes.byteLength, at: Date.now() }, bytes });
  }
  return result;
}

/**
 * Stores the files (originals in KV, for building the website later) and
 * returns the content blocks that show them to the model.
 */
export async function storeAndDescribe(
  env: Env,
  client: Anthropic,
  sessionId: string,
  files: IncomingFile[],
): Promise<Anthropic.Beta.BetaContentBlockParam[]> {
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const { meta, bytes } of files) {
    // Kept permanently, like the chats.
    await env.NORDWAVE_KV.put(fileKey(sessionId, meta.id), bytes, {
      metadata: { name: meta.name, mime: meta.mime },
    });

    if (meta.kind === "image" || meta.kind === "pdf") {
      if (meta.kind === "image" && meta.size > MAX_IMAGE_BYTES_FOR_MODEL) {
        blocks.push({ type: "text", text: `[Image "${meta.name}" is stored but too large to display here.]` });
        continue;
      }
      const uploaded = await client.files.upload({
        file: await toFile(bytes, meta.name, { type: meta.mime }),
      });
      meta.apiFileId = uploaded.id;
      blocks.push(
        meta.kind === "image"
          ? { type: "image", source: { type: "file", file_id: uploaded.id } }
          : { type: "document", source: { type: "file", file_id: uploaded.id }, title: meta.name },
      );
      continue;
    }

    const text = textOf(meta, bytes);
    blocks.push(
      text
        ? { type: "document", source: { type: "text", media_type: "text/plain", data: text }, title: meta.name }
        : { type: "text", text: `[File "${meta.name}" contains no readable text.]` },
    );
  }
  return blocks;
}

const KIND_LABELS: Record<StoredFile["kind"], string> = {
  image: "image",
  pdf: "PDF",
  docx: "Word document",
  text: "text file",
  svg: "SVG graphic",
};

/** Short note for the model that lists what was attached. */
export const attachmentNote = (files: StoredFile[]) =>
  `[The customer attached ${files.length === 1 ? "a file" : `${files.length} files`}: ${files
    .map((f) => `"${f.name}" (${KIND_LABELS[f.kind]})`)
    .join(", ")}. The originals are stored for building the website.]`;
