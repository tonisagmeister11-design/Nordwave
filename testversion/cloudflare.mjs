// Stand-ins for what Cloudflare provides, so the code in src/ runs unchanged in the browser.
import { loadOrder, saveOrder } from "../src/store";
import { pauseUntilClick } from "./ui.mjs";

export class WorkflowEntrypoint {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
export class NonRetryableError extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- KV: kept in this browser ----------

const openDb = () =>
  new Promise((resolve) => {
    try {
      const request = indexedDB.open("cyavo-test", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("kv");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null); // blocked: keep everything in memory until the page is closed
    }
  });

export function createKv() {
  const ready = openDb();
  const memory = new Map();
  const run = async (mode, work) => {
    const db = await ready;
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("kv", mode);
      const request = work(transaction.objectStore("kv"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error("storage"));
    });
  };
  const read = async (key) => {
    const entry = (await ready) ? await run("readonly", (store) => store.get(key)) : memory.get(key);
    if (entry?.expires && entry.expires < Date.now()) return undefined;
    return entry;
  };
  const as = (value, type) => {
    if (value === undefined) return null;
    if (type === "json") return JSON.parse(value);
    if (type === "arrayBuffer") return typeof value === "string" ? new TextEncoder().encode(value).buffer : value;
    return value;
  };
  return {
    get: async (key, type) => as((await read(key))?.value, type),
    async getWithMetadata(key, type) {
      const entry = await read(key);
      return { value: as(entry?.value, type), metadata: entry?.metadata ?? null };
    },
    async put(key, value, { metadata, expirationTtl } = {}) {
      if (ArrayBuffer.isView(value)) value = value.slice().buffer;
      const entry = { key, value, metadata, ...(expirationTtl ? { expires: Date.now() + expirationTtl * 1000 } : {}) };
      if (await ready) await run("readwrite", (store) => store.put(entry, key));
      else memory.set(key, entry);
    },
    async delete(key) {
      if (await ready) await run("readwrite", (store) => store.delete(key));
      else memory.delete(key);
    },
    async list({ prefix = "" } = {}) {
      const entries = (await ready)
        ? await run("readonly", (store) => store.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))
        : [...memory.values()].filter((entry) => entry.key.startsWith(prefix));
      return { keys: entries.map(({ key, metadata }) => ({ name: key, metadata })), list_complete: true };
    },
  };
}

// ---------- Workflows: run in this tab ----------

/** Problems that trying again by itself does not solve: the person decides when to go on. */
const WAIT_FOR_CLICK = new Set(["rate_limited", "not_granted", "sampling_disabled", "session_expired", "unavailable"]);

/** Notes at the order that its build waits, so the chat and the reports know it. */
async function setWaiting(env, { orderId, revision }, err) {
  const order = await loadOrder(env, orderId);
  if (order?.build?.revision !== revision) return;
  delete order.build.waiting;
  delete order.build.error;
  if (err) Object.assign(order.build, { waiting: err.reason ?? err.code ?? "error", error: String(err.message ?? err).slice(0, 300) });
  await saveOrder(env, order);
}

export function createWorkflows(Workflow, env, isOwner) {
  const instances = new Map();
  return {
    async create({ id, params }) {
      if (instances.has(id)) throw new Error("already exists");
      const instance = { status: "running" };
      instances.set(id, instance);
      const alive = () => {
        if (instance.status !== "running") throw new Error("terminated");
      };
      const step = {
        async do(name, config, work) {
          for (let attempt = 0; ; attempt++) {
            alive();
            try {
              const result = await work();
              alive();
              return result;
            } catch (err) {
              alive();
              if (err instanceof NonRetryableError) throw err;
              console.warn("Step failed", name, err);
              if (WAIT_FOR_CLICK.has(err?.code) || attempt >= 2) {
                await setWaiting(env, params, err);
                await pauseUntilClick(err);
                await setWaiting(env, params);
                attempt = -1;
              } else {
                await sleep(attempt ? 20000 : 5000);
              }
            }
          }
        },
        sleep: () => sleep(60000),
      };
      new Workflow({}, env).run({ payload: params, instanceId: id, timestamp: new Date() }, step).then(
        () => (instance.status = "complete"),
        (err) => {
          if (instance.status === "running") instance.status = "errored";
          console.warn("Build stopped", err);
        },
      );
    },
    get: async (id) => ({
      // A build that is unknown here runs in another tab, or stopped when its tab was closed.
      status: async () => ({ status: instances.get(id)?.status ?? (isOwner() ? "terminated" : "running") }),
      async terminate() {
        const instance = instances.get(id);
        if (instance?.status === "running") instance.status = "terminated";
      },
    }),
  };
}
