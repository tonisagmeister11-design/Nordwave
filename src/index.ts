import Anthropic from "@anthropic-ai/sdk";
import { LANGUAGE_NAMES, runAssistantTurn } from "./assistant";
import type { Quote } from "./pricing";
import { serveStatic } from "./static";
import { ORDER_STATUSES, type Env, type Order, type OrderStatus, type Session } from "./types";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 90;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_USER_TURNS = 40;
const MAX_MESSAGES_PER_IP_PER_HOUR = 60;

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

async function loadSession(env: Env, id: string): Promise<Session | null> {
  return env.NORDWAVE_KV.get<Session>(`session:${id}`, "json");
}

async function saveSession(env: Env, session: Session): Promise<void> {
  session.updatedAt = Date.now();
  await env.NORDWAVE_KV.put(`session:${session.id}`, JSON.stringify(session), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
}

async function saveOrder(env: Env, order: Order): Promise<void> {
  order.updatedAt = Date.now();
  await env.NORDWAVE_KV.put(`order:${order.id}`, JSON.stringify(order), {
    metadata: { status: order.status, createdAt: order.createdAt, email: order.email },
  });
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
    messages: session.transcript.map(({ role, text }) => ({ role, text })),
    quote: session.quote ? publicQuote(session.quote) : null,
    order: session.order ?? null,
  };
}

/** Rough per-IP limit to protect the API budget. */
async function rateLimited(env: Env, request: Request): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const hour = Math.floor(Date.now() / 3_600_000);
  const key = `rl:${ip}:${hour}`;
  const count = Number((await env.NORDWAVE_KV.get(key)) ?? 0) + 1;
  await env.NORDWAVE_KV.put(key, String(count), { expirationTtl: 3700 });
  return count > MAX_MESSAGES_PER_IP_PER_HOUR;
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return error("chat_not_configured", 503);

  const body = await readJson(request);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return error("empty_message", 400);
  if (message.length > MAX_MESSAGE_LENGTH) return error("message_too_long", 400);
  if (await rateLimited(env, request)) return error("rate_limited", 429);

  let session = isUuid(body?.sessionId) ? await loadSession(env, body.sessionId) : null;
  if (!session) {
    session = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lang: normalizeLang(body?.lang),
      userTurns: 0,
      history: [],
      transcript: [],
    };
  }
  session.lang = normalizeLang(body?.lang ?? session.lang);
  if (session.userTurns >= MAX_USER_TURNS) return error("conversation_limit", 429);

  try {
    const result = await runAssistantTurn(env, session, message);
    if (!result.text && !result.quote) {
      return json({ ...publicSession(session), reply: null, error: "no_reply" });
    }
    session.userTurns += 1;
    session.transcript.push({ role: "user", text: message, at: Date.now() });
    if (result.text) session.transcript.push({ role: "assistant", text: result.text, at: Date.now() });
    if (result.quote) session.quote = result.quote;
    await saveSession(env, session);
    return json({ ...publicSession(session), reply: result.text, newQuote: Boolean(result.quote) });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return error("busy", 503);
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      return error("assistant_unavailable", 502);
    }
    console.error("Chat error", err);
    return error("assistant_unavailable", 502);
  }
}

async function handleGetSession(url: URL, env: Env): Promise<Response> {
  const id = url.searchParams.get("id");
  if (!isUuid(id)) return error("invalid_session", 400);
  const session = await loadSession(env, id);
  if (!session) return error("not_found", 404);
  if (session.order) {
    // Pick up status changes made by the admin.
    const order = await env.NORDWAVE_KV.get<Order>(`order:${session.order.id}`, "json");
    if (order) session.order = { id: order.id, status: order.status, previewUrl: order.previewUrl };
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
  };
  await saveOrder(env, order);
  session.order = { id: order.id, status: order.status };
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

  const match = url.pathname.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})$/i);
  if (match) {
    const order = await env.NORDWAVE_KV.get<Order>(`order:${match[1]}`, "json");
    if (!order) return error("not_found", 404);
    if (request.method === "GET") {
      const session = await loadSession(env, order.sessionId);
      return json({ order, transcript: session?.transcript ?? [] });
    }
    if (request.method === "POST") {
      const body = await readJson(request);
      if (body?.status !== undefined) {
        if (!ORDER_STATUSES.includes(body.status as OrderStatus)) return error("invalid_status", 400);
        order.status = body.status as OrderStatus;
      }
      if (typeof body?.previewUrl === "string") order.previewUrl = body.previewUrl;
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
    if (!url.pathname.startsWith("/api/")) return serveStatic(request, url);

    if (url.pathname === "/api/chat" && request.method === "POST") return handleChat(request, env);
    if (url.pathname === "/api/session" && request.method === "GET") return handleGetSession(url, env);
    if (url.pathname === "/api/order" && request.method === "POST") return handleCreateOrder(request, env);
    if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, url, env);
    return error("not_found", 404);
  },
} satisfies ExportedHandler<Env>;
