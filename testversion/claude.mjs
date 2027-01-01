// Takes the place of the Anthropic SDK: the same requests, answered through the viewer's own Claude usage
// (the "sample" capability of the page) instead of the API key.
import { noteRequest } from "./report.mjs";
import { showReason } from "./ui.mjs";

class APIError extends Error {
  constructor(status, err) {
    super(err?.message ?? String(err));
    this.status = status;
    this.code = err?.code;
    this.reason = err?.reason;
  }
}
class BadRequestError extends APIError {}

export const toFile = async (bytes, name, { type } = {}) => new File([bytes], name, { type });

const MAX_BYTES = 250_000;
const bytesOf = (text) => new TextEncoder().encode(text).length;

let samplePromise;
async function getSample() {
  samplePromise ??= (window.claude?.use ? window.claude.use("sample") : Promise.resolve(null)).then((sample) => {
    if (!sample) return null;
    const noted = async (input, options) => {
      const start = Date.now();
      const entry = { kind: options.modelTier === "quick" ? "chat" : "build", asked: options.model, effort: options.effort };
      const note = (more) => void noteRequest(store, { ...entry, seconds: Math.round((Date.now() - start) / 1000), ...more }).catch(() => {});
      try {
        const result = await sample(input, options);
        note({ answered: result.modelApplied ?? `another model (${result.modelTierApplied})`, characters: result.text.length, truncated: result.truncated });
        return result;
      } catch (err) {
        note({ error: err?.reason ?? err?.code ?? "error" });
        throw err;
      }
    };
    return Object.assign(noted, { limits: () => sample.limits() });
  });
  const sample = await samplePromise;
  if (!sample) throw { code: "unavailable", message: "sample is not available" };
  return sample;
}

/** Blocks of a message as plain text. Images are collected and sent along with the last turn. */
function flatten(content, toolNames, images, files) {
  if (typeof content === "string") return content;
  return content
    .map((block) => {
      if (block.type === "text") return block.text;
      if (block.type === "document") {
        if (block.source.type === "text") return `<document title="${block.title}">\n${block.source.data}\n</document>`;
        return `[The PDF "${block.title}" can't be opened in this test version. Say so if its content matters, and ask for the text.]`;
      }
      if (block.type === "image") {
        if (!images) return "[You saw this image earlier in the conversation.]";
        const file = files.get(block.source.file_id);
        if (!file || images.length >= images.max) return "[Image, not shown here]";
        images.push(file);
        return `[Attached image ${images.length}]`;
      }
      if (block.type === "tool_use") {
        toolNames.set(block.id, block.name);
        return "";
      }
      if (block.type === "tool_result") return `[System note, not written by the customer. Result of ${toolNames.get(block.tool_use_id) ?? "the tool"}: ${block.content}]`;
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

// ---------- Chat ----------

/** Conversations that wait for the result of a tool call, by the id of the call. */
const waiting = new Map();

class Conversation {
  constructor(sample, input, options, tools) {
    this.events = [];
    this.calls = [];
    this.text = "";
    this.from = 0;
    sample(input, {
      ...options,
      onText: ({ text }) => (this.text = text),
      ...(tools.length
        ? {
            tools: tools.map((tool) => ({
              name: tool.name,
              description: tool.description.slice(0, 1000),
              inputSchema: tool.input_schema,
              execute: (input) =>
                new Promise((resolve, reject) => {
                  const call = { id: `toolu_${crypto.randomUUID()}`, name: tool.name, input, resolve, reject };
                  // Calls made in the same round arrive together.
                  if (this.calls.push(call) === 1) setTimeout(() => this.emit({ calls: this.calls.splice(0) }), 100);
                }),
            })),
          }
        : { cache: false }),
    }).then(
      (result) => this.emit({ done: result }),
      (err) => this.emit({ err }),
    );
  }
  emit(event) {
    this.events.push(event);
    this.wake?.();
  }
  async next() {
    while (!this.events.length) await new Promise((resolve) => (this.wake = resolve));
    const event = this.events.shift();
    if (event.err) throw event.err;
    const part = (text) => (text.trim() ? [{ type: "text", text: text.trim() }] : []);
    if (event.calls) {
      const content = [...part(this.text.slice(this.from)), ...event.calls.map(({ id, name, input }) => ({ type: "tool_use", id, name, input: input ?? {} }))];
      this.from = this.text.length;
      for (const call of event.calls) waiting.set(call.id, { call, conversation: this });
      return { content, stop_reason: "tool_use" };
    }
    return { content: part(event.done.text.slice(this.from)), stop_reason: "end_turn" };
  }
}

async function chat(params, files) {
  const sample = await getSample();
  const last = params.messages.at(-1);

  // Results of tool calls go back into the conversation that is waiting for them.
  const results = Array.isArray(last.content) ? last.content.filter((block) => block.type === "tool_result" && waiting.has(block.tool_use_id)) : [];
  if (results.length) {
    let conversation;
    for (const result of results) {
      const entry = waiting.get(result.tool_use_id);
      waiting.delete(result.tool_use_id);
      conversation = entry.conversation;
      if (result.is_error) entry.call.reject(new Error(result.content));
      else entry.call.resolve(result.content);
    }
    return conversation.next();
  }

  const limits = await sample.limits().catch(() => null);
  const images = Object.assign([], { max: limits?.images?.maxCount ?? 0 });
  const names = new Map();
  const tools = params.tools ?? [];
  const byText = tools.length > 0 && !limits?.tools;
  const turns = params.messages
    .map((message) => ({ role: message.role, content: flatten(message.content, names, message === last ? images : null, files) }))
    .filter((turn) => turn.content);
  const rules = [
    params.system,
    byText
      ? `# Tools\nYou can call these tools. To call one, reply with nothing but <tool name="NAME">{JSON input}</tool>; the result follows in a system note.\n${JSON.stringify(tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })))}`
      : "",
    "# Conversation\nEverything above are your instructions. The conversation with the customer follows. Reply with your next message to the customer only.",
  ].join("\n\n");
  const size = () => bytesOf(rules) + turns.reduce((sum, turn) => sum + bytesOf(turn.content), 0);
  while (turns.length > 1 && size() > MAX_BYTES) turns.shift();

  const options = { model: params.model, modelTier: "quick", effort: params.output_config.effort, ...(images.length ? { images: [...images] } : {}) };
  const response = await new Conversation(sample, [{ role: "user", content: rules }, ...turns], options, byText ? [] : tools).next();
  const text = response.content[0]?.text ?? "";
  const call = byText && text.match(/<tool name="(\w+)">([\s\S]*?)<\/tool>/);
  if (call) {
    return { content: [{ type: "tool_use", id: `toolu_${crypto.randomUUID()}`, name: call[1], input: JSON.parse(call[2] || "{}") }], stop_reason: "tool_use" };
  }
  return response;
}

// ---------- Building ----------

const FILE = /^=== FILE: (.+?) ===\r?\n([\s\S]*?)\r?\n=== END FILE ===/gm;
const FILE_FORMAT = `# Output format
Write each file like this, with its complete content exactly as it goes into the file (no Markdown fences, no comments about it, nothing before, between or after the files):
=== FILE: path/of/the/file.html ===
(content)
=== END FILE ===`;

/** Leaves out the content of the largest files that are not being written, until the text fits. */
function fit(text, limit) {
  const wanted = new Set([...(text.split("# Your task now")[1] ?? "").matchAll(/^- (\S+):/gm)].map((match) => match[1]));
  while (bytesOf(text) > limit) {
    let largest;
    for (const match of text.matchAll(/^--- (\S+) ---\n([\s\S]*?)(?=\n+--- \S+ ---\n|\n+# |$(?![\s\S]))/gm)) {
      if (match[2].length > 200 && (!largest || match[2].length - (wanted.has(match[1]) ? 1e6 : 0) > largest[2].length - (wanted.has(largest[1]) ? 1e6 : 0))) largest = match;
    }
    if (!largest) return text.slice(0, Math.floor(limit / 2));
    const at = largest.index + largest[0].length - largest[2].length;
    text = `${text.slice(0, at)}(${largest[2].length} characters, not shown because of the length limit)${text.slice(at + largest[2].length)}`;
  }
  return text;
}

async function build(params, files) {
  const sample = await getSample();
  const limits = await sample.limits().catch(() => null);
  const images = Object.assign([], { max: limits?.images?.maxCount ?? 0 });
  const schema = params.output_config.format.schema;
  const writesFiles = Boolean(schema.properties.files?.items?.properties?.content);
  const body = flatten(params.messages[0].content, new Map(), images, files);
  const format = writesFiles ? FILE_FORMAT : `# Output format\nReply with only one JSON object that matches this JSON schema, without Markdown fences:\n${JSON.stringify(schema)}`;
  const prompt = `${params.system}\n\n${body}\n\n${format}`;
  const options = {
    model: params.model,
    modelTier: "default",
    effort: params.output_config.effort,
    cache: false,
    ...(images.length ? { images: [...images] } : {}),
  };

  // An answer here is shorter than with the API: a long one is continued where it stopped.
  let text = "";
  let truncated = false;
  for (let round = 0; round < 7; round++) {
    const first = fit(prompt, MAX_BYTES - bytesOf(text));
    const input = text
      ? [
          { role: "user", content: first },
          { role: "assistant", content: text },
          { role: "user", content: "Your answer was cut off after the last line above. Continue with the very next line, in the same format. Repeat nothing and add no comment." },
        ]
      : first;
    let result;
    try {
      result = await sample(input, options);
    } catch (err) {
      // All the room went into thinking: think less.
      if (err?.code !== "empty_completion" || options.effort === "low") throw err;
      options.effort = options.effort === "high" ? "medium" : "low";
      continue;
    }
    truncated = result.truncated;
    text += result.text;
    if (!truncated) break;
    text = text.slice(0, text.lastIndexOf("\n") + 1);
  }

  if (writesFiles) {
    const written = [...text.matchAll(FILE)].map(([, path, content]) => ({ path: path.trim(), content: content.replace(/^```\w*\n([\s\S]*)\n```$/, "$1") }));
    if (!written.length) return { content: [], stop_reason: truncated ? "max_tokens" : "schema_enforcement_failed" };
    return { content: [{ type: "text", text: JSON.stringify({ files: written }) }], stop_reason: "end_turn" };
  }
  try {
    const value = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return { content: [{ type: "text", text: JSON.stringify(value) }], stop_reason: "end_turn" };
  } catch {
    return { content: [], stop_reason: "schema_enforcement_failed" };
  }
}

// ---------- The client ----------

/** Files for Claude, stored with everything else in this browser. */
let store;
export const useStore = (kv) => (store = kv);

async function filesOf(messages) {
  const files = new Map();
  for (const message of messages) {
    for (const block of Array.isArray(message.content) ? message.content : []) {
      const id = block.source?.file_id;
      if (!id || files.has(id)) continue;
      const { value, metadata } = await store.getWithMetadata(`apifile:${id}`, "arrayBuffer");
      if (value) files.set(id, new Blob([value], { type: metadata.type }));
    }
  }
  return files;
}

export default class Anthropic {
  static APIError = APIError;
  static BadRequestError = BadRequestError;

  files = {
    async upload({ file }) {
      const id = `file_${crypto.randomUUID()}`;
      await store.put(`apifile:${id}`, await file.arrayBuffer(), { metadata: { type: file.type } });
      return { id };
    },
    delete: (id) => store.delete(`apifile:${id}`),
  };

  beta = {
    messages: {
      async create(params) {
        const isBuild = Boolean(params.output_config?.format);
        const files = await filesOf(params.messages);
        for (let attempt = 0; ; attempt++) {
          try {
            return await (isBuild ? build : chat)(params, files);
          } catch (err) {
            console.warn("Claude", err?.code, err?.message ?? err);
            if (err?.code === "refused") return { content: [], stop_reason: "refusal" };
            // One more try after a short interruption; everything else is up to the person.
            if (err?.code === "upstream_error" && attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 3000));
              continue;
            }
            if (!isBuild) showReason(err);
            throw new APIError(401, err);
          }
        }
      },
    },
  };
}
