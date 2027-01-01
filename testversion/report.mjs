// Notes how far the builds are and which model answered, so that Claude can look it up when the owner asks.
// Kept in the database of the page, readable by its owner only. It holds no chats and no files.
import { buildProgress } from "../src/workflow";
import { loadOrder } from "../src/store";

let dbPromise;
const getDb = () => (dbPromise ??= Promise.resolve(window.claude?.use?.("db")).catch(() => null));

const pending = new Map();
/** Writes one document after the other; of several versions only the newest. */
async function write(path, data) {
  const db = await getDb();
  if (!db) return;
  const busy = pending.has(path);
  pending.set(path, data);
  if (busy) return;
  while (pending.get(path)) {
    const next = pending.get(path);
    pending.set(path, null);
    try {
      await db.doc(path).set(next);
    } catch (err) {
      console.warn("Report", path, err?.code, err?.message);
    }
  }
  pending.delete(path);
}

const LOG_KEY = "test:log";
let log = null;
/** One request to Claude: which model was asked for, which one answered, how long it took. */
export async function noteRequest(kv, entry) {
  log ??= (await kv.get(LOG_KEY, "json")) ?? [];
  log = [...log, { at: new Date().toISOString(), ...entry }].slice(-80);
  await kv.put(LOG_KEY, JSON.stringify(log));
  await write("log/claude", { requests: log });
}

export function startReports(env) {
  const sent = new Map();
  const check = async () => {
    const { keys } = await env.NORDWAVE_KV.list({ prefix: "order:" });
    for (const key of keys) {
      const order = await loadOrder(env, key.name.slice("order:".length));
      if (!order) continue;
      const progress = order.status === "in_progress" ? await buildProgress(env, order) : null;
      const data = {
        status: order.status,
        model: order.siteModel ?? null,
        scope: `${order.quote.package}, ${order.quote.totalPages} pages, ${order.quote.addons.join(" ") || "no add-ons"}`,
        revision: order.build?.revision ?? 0,
        progress,
        paused: order.build?.waiting ?? null,
        error: order.build?.error ?? null,
        queuedAt: new Date(order.build?.queuedAt ?? order.createdAt).toISOString(),
        finishedAt: order.build?.finishedAt ? new Date(order.build.finishedAt).toISOString() : null,
      };
      const text = JSON.stringify(data);
      const before = sent.get(order.id);
      // While a website is being built, a sign of life every minute shows that the page is open.
      if (before?.text === text && (!progress || Date.now() - before.at < 60_000)) continue;
      sent.set(order.id, { text, at: Date.now() });
      await write(`builds/${order.id}`, { ...data, seenAt: new Date().toISOString() });
    }
  };
  const loop = async () => {
    await check().catch((err) => console.warn("Report", err));
    setTimeout(loop, 10_000);
  };
  loop();
}
