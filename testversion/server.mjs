// The test version: the whole Worker from src/ runs inside the page. Requests of the page that would go to
// the server are answered right here, chats and websites are kept in this browser, and Claude is asked
// through the usage of whoever has the page open. Built by scripts/build-testversion.mjs.
import worker, { BuildWorkflow } from "../src/index";
import { checkBuilds } from "../src/build";
import { loadOrder, saveOrder } from "../src/store";
import { useStore } from "./claude.mjs";
import { createKv, createWorkflows } from "./cloudflare.mjs";
import { createPreviews } from "./preview.mjs";
import { startReports } from "./report.mjs";
import { askTestPayment } from "./ui.mjs";

/* global __CHAT_MODEL__, __CHAT_EFFORT__, __LIVE__ */
const ORIGIN = "https://cyavo.test";

/** Only one tab continues builds that were interrupted. */
let owner = !navigator.locks;

const kv = createKv();
useStore(kv);
const env = {
  NORDWAVE_KV: kv,
  ANTHROPIC_API_KEY: "test",
  STRIPE_SECRET_KEY: "test",
  CHAT_MODEL: __CHAT_MODEL__,
  CHAT_EFFORT: __CHAT_EFFORT__,
};
env.BUILD_WORKFLOW = createWorkflows(BuildWorkflow, env, () => owner);

const serve = (path, init = {}) => {
  const headers = new Headers(init.headers);
  // The daily limits per visitor make no sense for tests.
  headers.set("cf-connecting-ip", crypto.randomUUID());
  return worker.fetch(new Request(ORIGIN + path, { method: init.method, body: init.body, headers }), env);
};
const showPreview = createPreviews(serve, env);

startReports(env);

// ---------- Stripe, pretended ----------

async function stripe(url, init) {
  const json = (data) => new Response(JSON.stringify(data));
  const id = url.split("/checkout/sessions/")[1];
  if (id) return json(await kv.get(`stripe:${decodeURIComponent(id)}`, "json"));
  const params = new URLSearchParams(init.body);
  const amount = Number(params.get("line_items[0][price_data][unit_amount]")) / 100;
  const paid = await askTestPayment(`${amount.toLocaleString("de-AT")} €`);
  const checkout = {
    id: `cs_${crypto.randomUUID()}`,
    url: paid ? null : "#chat",
    status: paid ? "complete" : "expired",
    payment_status: paid ? "paid" : "unpaid",
    client_reference_id: params.get("client_reference_id"),
  };
  await kv.put(`stripe:${checkout.id}`, JSON.stringify(checkout));
  return json(checkout);
}

// ---------- The page and its server ----------

const realFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  if (typeof input === "string" && input.startsWith("/")) return serve(input, init);
  if (typeof input === "string" && input.startsWith("https://api.stripe.com/")) return stripe(input, init ?? {});
  return realFetch(input, init);
};

const setAttribute = Element.prototype.setAttribute;
const blobUrls = new Map();
/** A file of the chat as an address the browser can show. */
const blobUrl = (path) => {
  if (!blobUrls.has(path)) blobUrls.set(path, serve(path).then((response) => response.blob()).then((blob) => URL.createObjectURL(blob)));
  return blobUrls.get(path);
};
Element.prototype.setAttribute = function (name, value) {
  if (typeof value === "string" && value.startsWith("/")) {
    if (this.localName === "iframe" && name === "src" && value.startsWith("/preview/")) return void showPreview(this, value);
    if ((name === "src" || name === "href") && value.startsWith("/api/file?")) {
      return void blobUrl(value).then((url) => setAttribute.call(this, name, url));
    }
    if (name === "href" && /^\/\w+\.html/.test(value)) return setAttribute.call(this, name, __LIVE__ + value);
  }
  return setAttribute.call(this, name, value);
};

// Downloads go through Claude, which asks before it saves the file.
const blobs = new Map();
const createObjectURL = URL.createObjectURL;
URL.createObjectURL = (blob) => {
  const url = createObjectURL.call(URL, blob);
  if (blob.type === "application/zip") blobs.set(url, blob);
  return url;
};
const click = HTMLElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
  const data = this.download && blobs.get(this.href);
  if (!data) return click.call(this);
  const filename = this.download;
  Promise.resolve(window.claude?.use?.("downloads"))
    .then((downloads) => downloads?.save({ filename, data }))
    .catch((err) => console.warn("Download", err?.code, err?.message));
};

// ---------- Builds that were interrupted when the page was closed ----------

async function resume() {
  const { keys } = await kv.list({ prefix: "order:" });
  const open = keys.filter((key) => key.metadata?.status === "in_progress");
  for (const key of open) {
    const order = await loadOrder(env, key.name.slice("order:".length));
    if (!order?.build) continue;
    order.build.launchedAt = 0;
    await saveOrder(env, order);
  }
  if (open.length) await checkBuilds(env);
}
if (navigator.locks) {
  navigator.locks
    .request("cyavo-test-builds", () => {
      owner = true;
      resume();
      return new Promise(() => {}); // kept until the tab is closed
    })
    .catch(() => {
      owner = true;
      resume();
    });
} else resume();
