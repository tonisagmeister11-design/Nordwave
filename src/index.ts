import Anthropic from "@anthropic-ai/sdk";
import { LANGUAGE_NAMES, createClient, runAssistantTurn, type OrderContext } from "./assistant";
import { MAX_REVISIONS, checkBuilds, ensureBuild, resumeBuild, servePreview, startBuild } from "./build";
import { loadOrder, loadSession, orderStatus, saveOrder, saveSession, type SessionSummary } from "./store";
import {
  FileError,
  MAX_FILES_PER_SESSION,
  MAX_MESSAGE_BYTES,
  attachmentNote,
  deleteSessionFiles,
  readStoredFile,
  storeAndDescribe,
  validateUploads,
  type IncomingFile,
} from "./files";
import { DEFAULT_SITE_MODEL, isSiteModel } from "./models";
import type { Quote } from "./pricing";
import { serveStatic } from "./static";
import { ORDER_STATUSES, type Env, type Order, type OrderStatus, type Session } from "./types";

const MAX_MESSAGE_LENGTH = 2000;
const MAX_USER_TURNS = 150;
const MAX_MESSAGES_PER_IP_PER_HOUR = 60;
const MAX_FILES_PER_IP_PER_HOUR = 40;

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const error = (code: string, status: number): Response => json({ error: code }, status);

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const normalizeLang = (value: unknown): string =>
  typeof value === "string" && value in LANGUAGE_NAMES ? value : "en";

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The build effort is internal and not shown to the customer. */
function publicQuote(quote: Quote) {
  const { buildEffort: _internal, ...rest } = quote;
  return rest;
}

/** What the browser may see of a session. */
function publicSession(session: Session) {
  return {
    sessionId: session.id,
    messages: session.transcript.map(({ role, text, files }) => ({
      role,
      text,
      ...(files?.length
        ? {
            files: files
              .map((id) => session.files?.find((f) => f.id === id))
              .filter((f) => f !== undefined)
              .map(({ id, name, kind, mime, size }) => ({ id, name, kind, mime, size })),
          }
        : {}),
    })),
    quote: session.quote ? publicQuote(session.quote) : null,
    order: session.order ?? null,
  };
}

/** Rough per-IP limits to protect the API budget. */
async function rateLimited(env: Env, request: Request, files: number): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const hour = Math.floor(Date.now() / 3_600_000);
  const bump = async (key: string, amount: number) => {
    const count = Number((await env.NORDWAVE_KV.get(key)) ?? 0) + amount;
    await env.NORDWAVE_KV.put(key, String(count), { expirationTtl: 3700 });
    return count;
  };
  const messages = await bump(`rl:${ip}:${hour}`, 1);
  const uploads = files > 0 ? await bump(`rlf:${ip}:${hour}`, files) : 0;
  return messages > MAX_MESSAGES_PER_IP_PER_HOUR || uploads > MAX_FILES_PER_IP_PER_HOUR;
}

interface ChatInput {
  message: string;
  sessionId: unknown;
  lang: unknown;
  /** Id the browser gives each message; a resent message gets the same answer again. */
  clientId?: string;
  /** The model chosen for the website. */
  siteModel: unknown;
  uploads: File[];
}

/** Reads a chat request: JSON for text only, multipart form data when files are attached. */
async function readChatInput(request: Request): Promise<ChatInput | null> {
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_MESSAGE_BYTES + 1_000_000) {
      throw new FileError("file_too_large");
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return null;
    }
    const field = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : undefined;
    };
    return {
      message: (field("message") ?? "").trim(),
      sessionId: field("sessionId"),
      lang: field("lang"),
      clientId: field("clientId"),
      siteModel: field("siteModel"),
      uploads: form.getAll("files").filter((value): value is File => typeof value !== "string"),
    };
  }
  const body = await readJson(request);
  if (!body) return null;
  return {
    message: typeof body.message === "string" ? body.message.trim() : "",
    sessionId: body.sessionId,
    lang: body.lang,
    clientId: typeof body.clientId === "string" ? body.clientId : undefined,
    siteModel: body.siteModel,
    uploads: [],
  };
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return error("chat_not_configured", 503);

  let input: ChatInput | null;
  let incoming: IncomingFile[];
  try {
    input = await readChatInput(request);
    if (!input) return error("bad_request", 400);
    incoming = await validateUploads(input.uploads);
  } catch (err) {
    if (err instanceof FileError) return error(err.message, 400);
    throw err;
  }
  const { message } = input;
  if (!message && incoming.length === 0) return error("empty_message", 400);
  if (message.length > MAX_MESSAGE_LENGTH) return error("message_too_long", 400);
  if (await rateLimited(env, request, incoming.length)) return error("rate_limited", 429);

  let session = isUuid(input.sessionId) ? await loadSession(env, input.sessionId) : null;
  if (!session) {
    session = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lang: normalizeLang(input.lang),
      userTurns: 0,
      history: [],
      transcript: [],
    };
  }
  // The browser sent this message again (e.g. the connection dropped): answer it from what we saved.
  const clientId = input.clientId && /^[\w-]{8,64}$/.test(input.clientId) ? input.clientId : undefined;
  if (clientId && session.lastRequest?.id === clientId) {
    return json({ ...publicSession(session), reply: session.lastRequest.reply, newQuote: session.lastRequest.newQuote });
  }
  session.lang = normalizeLang(input.lang ?? session.lang);
  if (session.userTurns >= MAX_USER_TURNS) return error("conversation_limit", 429);
  if ((session.files?.length ?? 0) + incoming.length > MAX_FILES_PER_SESSION) return error("session_file_limit", 400);

  // The order's status may have changed in the background (build finished).
  let order = session.order ? await loadOrder(env, session.order.id) : null;
  if (order) session.order = orderStatus(order);
  const orderContext: OrderContext | undefined = order
    ? {
        status: order.status,
        building: order.status === "in_progress",
        stopped: order.status === "in_progress" && Boolean(order.build?.permanent),
        previewSummary: order.previewSummary,
        revisionsLeft: Math.max(0, MAX_REVISIONS - (order.changeLog?.length ?? 0)),
      }
    : undefined;
  const onChangeRequest = async (changes: string): Promise<string> => {
    order = session.order ? await loadOrder(env, session.order.id) : null;
    if (!order || order.status !== "preview_ready") return "Changes can only be requested while a preview is shown.";
    if ((order.changeLog?.length ?? 0) >= MAX_REVISIONS) {
      return "All included change rounds are used up. Tell the customer politely that further changes are not included in this order.";
    }
    if (isSiteModel(input.siteModel)) order.siteModel = input.siteModel;
    await startBuild(env, order, changes);
    session.order = orderStatus(order);
    return "The new version is being built. The customer now sees 'in progress' and gets the new preview in this chat, usually within about half an hour.";
  };

  try {
    const client = createClient(env);
    let content: string | Anthropic.Beta.BetaContentBlockParam[] = message;
    if (incoming.length > 0) {
      const fileBlocks = await storeAndDescribe(env, client, session.id, incoming);
      const note = attachmentNote(incoming.map((f) => f.meta));
      content = [...fileBlocks, { type: "text", text: message ? `${note}\n\n${message}` : note }];
    }

    const historyLength = session.history.length;
    let result;
    try {
      result = await runAssistantTurn(client, env, session, content, orderContext, onChangeRequest);
    } catch (err) {
      // A history the API does not accept any more would block this chat for good:
      // rebuild it from the plain conversation and try once more.
      if (!(err instanceof Anthropic.BadRequestError) || isBillingError(err)) throw err;
      console.error("Chat history rejected, rebuilding it", session.id, err.message);
      session.history.length = historyLength;
      session.history = historyFromTranscript(session);
      result = await runAssistantTurn(client, env, session, content, orderContext, onChangeRequest);
    }
    if (!result.text && !result.quote) {
      return json({ ...publicSession(session), reply: null, error: "no_reply" });
    }
    session.userTurns += 1;
    if (incoming.length > 0) session.files = [...(session.files ?? []), ...incoming.map((f) => f.meta)];
    session.transcript.push({
      role: "user",
      text: message,
      at: Date.now(),
      ...(incoming.length > 0 ? { files: incoming.map((f) => f.meta.id) } : {}),
    });
    if (result.text) session.transcript.push({ role: "assistant", text: result.text, at: Date.now() });
    if (result.quote) session.quote = result.quote;
    if (clientId) session.lastRequest = { id: clientId, reply: result.text, newQuote: Boolean(result.quote) };
    await saveSession(env, session);
    return json({ ...publicSession(session), reply: result.text, newQuote: Boolean(result.quote) });
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      // No credit or a wrong key: trying again does not help.
      if (isBillingError(err) || err.status === 401 || err.status === 403) return error("assistant_unavailable", 502);
    } else {
      console.error("Chat error", err);
    }
    // Everything else (overload, timeouts, network): the browser sends the message again.
    return error("busy", 503);
  }
}

const isBillingError = (err: Error) => /credit balance|billing/i.test(err.message);

/** The conversation as plain text messages, used when the full history can't be sent any more. */
function historyFromTranscript(session: Session): Anthropic.Beta.BetaMessageParam[] {
  const history: { role: "user" | "assistant"; content: string }[] = [];
  for (const entry of session.transcript) {
    const text = entry.text || "(sent files)";
    const last = history[history.length - 1];
    if (last?.role === entry.role) last.content += `\n\n${text}`;
    else history.push({ role: entry.role, content: text });
  }
  // The new message is added as the next user turn.
  if (history[history.length - 1]?.role === "user") history.pop();
  return history;
}

/** Serves a stored file. The session id acts as the key, as for /api/session. */
async function serveFile(env: Env, sessionId: string, fileId: string, download: boolean): Promise<Response> {
  const { value, metadata } = await readStoredFile(env, sessionId, fileId);
  if (!value || !metadata) return error("not_found", 404);
  const inline = !download && /^(image\/(jpeg|png|gif|webp|svg\+xml)|application\/pdf)$/.test(metadata.mime);
  return new Response(value, {
    headers: {
      "content-type": metadata.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(metadata.name)}`,
      "cache-control": "private, max-age=86400",
      "content-security-policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}

async function handleGetFile(url: URL, env: Env): Promise<Response> {
  const sessionId = url.searchParams.get("session");
  const fileId = url.searchParams.get("id");
  if (!isUuid(sessionId) || !isUuid(fileId)) return error("not_found", 404);
  return serveFile(env, sessionId, fileId, false);
}

async function handleGetSession(url: URL, env: Env): Promise<Response> {
  const id = url.searchParams.get("id");
  if (!isUuid(id)) return error("invalid_session", 400);
  const session = await loadSession(env, id);
  if (!session) return error("not_found", 404);
  if (session.order) {
    // Pick up status changes from the build or the admin.
    const order = await loadOrder(env, session.order.id);
    if (order) {
      try {
        await ensureBuild(env, order);
      } catch (err) {
        console.error("Could not start build", order.id, err);
      }
      session.order = orderStatus(order);
    }
  }
  return json(publicSession(session));
}

async function handleCreateOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!isUuid(body?.sessionId)) return error("invalid_session", 400);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 200) : "";
  if (!name) return error("name_required", 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return error("invalid_email", 400);
  if (body?.acceptTerms !== true) return error("terms_required", 400);
  // Consumers: the request to start right away (the right of withdrawal ends on full delivery).
  if (body?.startNow !== true) return error("start_now_required", 400);

  const session = await loadSession(env, body.sessionId);
  if (!session) return error("not_found", 404);
  if (!session.quote) return error("no_quote", 400);
  if (body?.quoteId !== session.quote.id) return error("quote_outdated", 409);
  if (session.order) return json(publicSession(session));

  const now = Date.now();
  const order: Order = {
    id: crypto.randomUUID(),
    sessionId: session.id,
    createdAt: now,
    updatedAt: now,
    status: "in_progress",
    name,
    email,
    lang: session.lang,
    quote: session.quote,
    siteModel: isSiteModel(body.siteModel) ? body.siteModel : DEFAULT_SITE_MODEL,
    termsAcceptedAt: now,
    startNowRequestedAt: now,
  };
  await startBuild(env, order);
  session.order = orderStatus(order);
  await saveSession(env, session);
  return json(publicSession(session));
}

function isAdmin(request: Request, env: Env): boolean {
  const header = request.headers.get("authorization") ?? "";
  return Boolean(env.ADMIN_TOKEN) && header === `Bearer ${env.ADMIN_TOKEN}`;
}

async function handleAdmin(request: Request, url: URL, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return error("unauthorized", 401);

  if (request.method === "GET" && url.pathname === "/api/admin/orders") {
    const list = await env.NORDWAVE_KV.list({ prefix: "order:" });
    const orders = await Promise.all(list.keys.map((key) => env.NORDWAVE_KV.get<Order>(key.name, "json")));
    return json({ orders: orders.filter(Boolean).sort((a, b) => b!.createdAt - a!.createdAt) });
  }

  // All chats, newest first (also those without an order).
  if (request.method === "GET" && url.pathname === "/api/admin/sessions") {
    const sessions: (SessionSummary & { id: string })[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.NORDWAVE_KV.list<SessionSummary>({ prefix: "session:", cursor });
      for (const key of page.keys) {
        sessions.push({ id: key.name.slice("session:".length), ...(key.metadata ?? ({} as SessionSummary)) });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    sessions.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return json({ count: sessions.length, sessions });
  }

  const sessionMatch = url.pathname.match(/^\/api\/admin\/sessions\/([0-9a-f-]{36})$/i);
  if (sessionMatch) {
    const session = await loadSession(env, sessionMatch[1]);
    if (!session) return error("not_found", 404);
    if (request.method === "GET") {
      return json({
        id: session.id,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        lang: session.lang,
        transcript: session.transcript,
        files: session.files ?? [],
        quote: session.quote ?? null,
        order: session.order ?? null,
      });
    }
    // Delete a chat with all its files, e.g. when a customer asks for it.
    if (request.method === "DELETE") {
      await deleteSessionFiles(env, env.ANTHROPIC_API_KEY ? createClient(env) : null, session.id, session.files ?? []);
      await env.NORDWAVE_KV.delete(`session:${session.id}`);
      return json({ deleted: session.id });
    }
  }

  const file = url.pathname.match(/^\/api\/admin\/files\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/i);
  if (file && request.method === "GET") return serveFile(env, file[1], file[2], true);

  // Start the build of an order again (e.g. after a failure).
  const rebuild = url.pathname.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})\/build$/i);
  if (rebuild && request.method === "POST") {
    const order = await loadOrder(env, rebuild[1]);
    if (!order) return error("not_found", 404);
    // Continue the current revision (parts already written are kept) or, with ?fresh=1, build it anew.
    if (order.build && !url.searchParams.has("fresh")) {
      order.status = "in_progress";
      order.build = { ...order.build, state: "queued" };
      delete order.build.hold;
      await resumeBuild(env, order, "admin");
    } else {
      await startBuild(env, order, order.build?.changes);
    }
    return json({ order });
  }

  const match = url.pathname.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})$/i);
  if (match) {
    const order = await env.NORDWAVE_KV.get<Order>(`order:${match[1]}`, "json");
    if (!order) return error("not_found", 404);
    if (request.method === "GET") {
      const session = await loadSession(env, order.sessionId);
      return json({ order, transcript: session?.transcript ?? [], files: session?.files ?? [] });
    }
    if (request.method === "POST") {
      const body = await readJson(request);
      if (body?.status !== undefined) {
        if (!ORDER_STATUSES.includes(body.status as OrderStatus)) return error("invalid_status", 400);
        order.status = body.status as OrderStatus;
      }
      if (typeof body?.previewUrl === "string") order.previewUrl = body.previewUrl;
      // Hold: the build is not started or continued automatically until released.
      if (typeof body?.hold === "boolean" && order.build) {
        order.build = { ...order.build, hold: body.hold };
        if (!body.hold) delete order.build.hold;
      }
      await saveOrder(env, order);
      return json({ order });
    }
  }
  return error("not_found", 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/robots.txt") {
      return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${url.origin}/sitemap.xml\n`, {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    if (url.pathname === "/sitemap.xml") {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url.origin}/</loc></url>\n</urlset>\n`;
      return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
    }
    if (url.pathname.startsWith("/preview/")) return servePreview(env, url);
    if (!url.pathname.startsWith("/api/")) return serveStatic(request, url);

    if (url.pathname === "/api/chat" && request.method === "POST") return handleChat(request, env);
    if (url.pathname === "/api/session" && request.method === "GET") return handleGetSession(url, env);
    if (url.pathname === "/api/file" && request.method === "GET") return handleGetFile(url, env);
    if (url.pathname === "/api/order" && request.method === "POST") return handleCreateOrder(request, env);
    if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, url, env);
    return error("not_found", 404);
  },

  /** Every ten minutes: makes sure every order in progress has a running build. */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(checkBuilds(env));
  },
} satisfies ExportedHandler<Env>;

export { BuildWorkflow } from "./workflow";
