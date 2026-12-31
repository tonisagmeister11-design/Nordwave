import type { Env, Order, Session } from "./types";

/** Short overview of a chat, stored with it so the admin list needs no extra reads. */
export interface SessionSummary {
  createdAt: number;
  updatedAt: number;
  lang: string;
  messages: number;
  files: number;
  orderId?: string;
  total?: number;
  preview: string;
}

export async function loadSession(env: Env, id: string): Promise<Session | null> {
  return env.NORDWAVE_KV.get<Session>(`session:${id}`, "json");
}

/** Chats are kept permanently (no expiry). */
export async function saveSession(env: Env, session: Session): Promise<void> {
  session.updatedAt = Date.now();
  const firstMessage = session.transcript.find((entry) => entry.role === "user")?.text ?? "";
  const metadata: SessionSummary = {
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    lang: session.lang,
    messages: session.transcript.length,
    files: session.files?.length ?? 0,
    ...(session.order ? { orderId: session.order.id } : {}),
    ...(session.quote ? { total: session.quote.oneTimeTotal } : {}),
    preview: firstMessage.slice(0, 100),
  };
  await env.NORDWAVE_KV.put(`session:${session.id}`, JSON.stringify(session), { metadata });
}

export async function loadOrder(env: Env, id: string): Promise<Order | null> {
  return env.NORDWAVE_KV.get<Order>(`order:${id}`, "json");
}

export async function saveOrder(env: Env, order: Order): Promise<void> {
  order.updatedAt = Date.now();
  await env.NORDWAVE_KV.put(`order:${order.id}`, JSON.stringify(order), {
    metadata: { status: order.status, createdAt: order.createdAt, email: order.email },
  });
}

/**
 * Whether this is a binding order. The offer is accepted after the preview, so an
 * order from before that rule is an open offer again while its preview is shown.
 */
export const isAccepted = (order: Order): boolean =>
  Boolean(order.termsAcceptedAt) && order.status !== "in_progress" && order.status !== "preview_ready";

/** The part of an order the chat may show. */
export const orderStatus = (order: Order): NonNullable<Session["order"]> => ({
  id: order.id,
  status: order.status,
  previewUrl: order.previewUrl,
  ...(order.previewApprovedAt ? { approved: true } : {}),
  ...(isAccepted(order) ? { accepted: true } : {}),
});
