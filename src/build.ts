import { readStoredFile } from "./files";
import { loadOrder, saveOrder } from "./store";
import type { Env, Order } from "./types";

/** How many change requests a customer can make after the first preview. */
export const MAX_REVISIONS = 5;

/** A built website as stored in KV. */
export interface Site {
  orderId: string;
  sessionId: string;
  revision: number;
  builtAt: number;
  summary: string;
  /** Text files written by the model: path → content. */
  files: Record<string, string>;
  /** Customer files used on the site: path (relative to webRoot) → stored file. */
  assets: Record<string, { fileId: string; mime: string }>;
  /** Folder with the files a browser loads: "" for websites, "public/" for web apps. */
  webRoot?: string;
}

export const siteKey = (orderId: string) => `site:${orderId}`;

export const loadSite = (env: Env, orderId: string) => env.NORDWAVE_KV.get<Site>(siteKey(orderId), "json");

// ---------- Starting and watching builds ----------

const instanceIdOf = (orderId: string, revision: number, attempt: number) => `${orderId}-r${revision}-a${attempt}`;

/** Starts a Workflow instance for the order's current revision, with the next free attempt number. */
async function launch(env: Env, order: Order): Promise<void> {
  const build = order.build!;
  for (let attempt = (build.attempt ?? 0) + 1; ; attempt++) {
    const id = instanceIdOf(order.id, build.revision, attempt);
    try {
      await env.BUILD_WORKFLOW.create({ id, params: { orderId: order.id, revision: build.revision } });
    } catch (err) {
      // The id exists already (an earlier attempt was started but not saved): take the next one.
      if (/already exists|duplicate/i.test(String(err)) && attempt < (build.attempt ?? 0) + 20) continue;
      throw err;
    }
    build.attempt = attempt;
    build.instanceId = id;
    build.launchedAt = Date.now();
    await saveOrder(env, order);
    return;
  }
}

/** Starts a new build revision. Changes is the customer's change request, empty for the first build. */
export async function startBuild(env: Env, order: Order, changes?: string): Promise<void> {
  const previous = order.build?.instanceId;
  const revision = (order.build?.revision ?? 0) + 1;
  order.status = "in_progress";
  order.build = { state: "queued", revision, queuedAt: Date.now(), ...(changes ? { changes } : {}) };
  if (changes) order.changeLog = [...(order.changeLog ?? []), changes];
  await saveOrder(env, order);
  if (previous) {
    try {
      await (await env.BUILD_WORKFLOW.get(previous)).terminate();
    } catch {
      // Already finished.
    }
  }
  await launch(env, order);
}

/** Continues the current revision in a fresh instance; parts already written are kept. */
export async function resumeBuild(env: Env, order: Order, reason: string): Promise<void> {
  console.warn("Resuming build", order.id, "revision", order.build?.revision, reason);
  if (order.build?.instanceId) {
    try {
      await (await env.BUILD_WORKFLOW.get(order.build.instanceId)).terminate();
    } catch {
      // Already finished.
    }
  }
  order.build = { ...order.build!, state: order.build!.state === "failed" ? "queued" : order.build!.state };
  delete order.build.permanent;
  await launch(env, order);
}

/** Check the Workflow at most this often per order. */
const CHECK_AFTER_MS = 3 * 60 * 1000;

/**
 * Makes sure every order in progress has a running build. Called when the
 * customer's chat checks the status and every ten minutes by the cron trigger.
 * Builds only stop for good when Claude declines the project.
 */
export async function ensureBuild(env: Env, order: Order): Promise<void> {
  if (order.status !== "in_progress") return;
  const build = order.build;
  if (!build) return startBuild(env, order);
  if (build.hold || build.permanent || build.state === "done") return;
  // Older orders from before the Workflows (no instance) and failed builds.
  if (!build.instanceId || build.state === "failed") return resumeBuild(env, order, "no running instance");
  if (Date.now() - (build.launchedAt ?? build.queuedAt) < CHECK_AFTER_MS) return;

  let status: InstanceStatus["status"];
  try {
    status = (await (await env.BUILD_WORKFLOW.get(build.instanceId)).status()).status;
  } catch (err) {
    console.error("Could not read build instance", build.instanceId, err);
    status = "unknown";
  }
  if (status === "errored" || status === "terminated" || status === "unknown" || status === "complete") {
    // "complete" while the order is still in progress means it stopped without a preview: continue.
    const fresh = await loadOrder(env, order.id);
    if (fresh?.status !== "in_progress" || fresh.build?.instanceId !== build.instanceId || fresh.build.permanent) return;
    await resumeBuild(env, fresh, `instance ${status}`);
  }
}

/** Cron: looks after all orders in progress, so no build is ever left behind. */
export async function checkBuilds(env: Env): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.NORDWAVE_KV.list<{ status?: string }>({ prefix: "order:", cursor });
    for (const key of page.keys) {
      if (key.metadata?.status !== "in_progress") continue;
      const order = await loadOrder(env, key.name.slice("order:".length));
      if (!order) continue;
      try {
        await ensureBuild(env, order);
      } catch (err) {
        console.error("Could not check build", order.id, err);
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

// ---------- Serving the preview ----------

const CONTENT_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  webmanifest: "application/manifest+json",
};

const WATERMARK_TILE = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><text x="20" y="130" transform="rotate(-24 160 110)" font-family="system-ui,sans-serif" font-size="26" font-weight="700" fill="rgba(127,127,127,0.13)">PREVIEW · CYAVO</text></svg>`,
);

/**
 * Marks the page as a preview: a label and a light pattern over the whole page.
 * In its own tab the label leads back to the chat; inside the chat there is a bar for that.
 */
const watermark = (ownTab: boolean) => `
<div aria-hidden="true" style="position:fixed;inset:0;z-index:2147483646;pointer-events:none;background-image:url('data:image/svg+xml,${WATERMARK_TILE}')"></div>
<${ownTab ? 'a href="/#chat"' : "div"} style="position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;pointer-events:${ownTab ? "auto" : "none"};text-decoration:none;white-space:nowrap;padding:8px 16px;border-radius:999px;background:rgba(10,14,28,0.86);color:#fff;font:600 13px/1.2 system-ui,-apple-system,sans-serif;letter-spacing:0.02em;box-shadow:0 6px 24px rgba(0,0,0,0.28)">${ownTab ? "← Cyavo · Chat</a>" : "Preview · Cyavo</div>"}
`;

function withWatermark(html: string, ownTab: boolean): string {
  const mark = watermark(ownTab);
  const robots = '<meta name="robots" content="noindex, nofollow">';
  let out = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (tag) => `${tag}${robots}`) : robots + html;
  out = /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${mark}</body>`) : out + mark;
  return out;
}

const PREVIEW_HEADERS = {
  // The preview runs in a sandbox without access to the Cyavo site (its own origin).
  "content-security-policy": "sandbox allow-scripts allow-forms allow-popups allow-modals allow-popups-to-escape-sandbox",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-cache",
  vary: "Sec-Fetch-Dest",
};

export async function servePreview(env: Env, request: Request, url: URL): Promise<Response> {
  const match = url.pathname.match(/^\/preview\/([0-9a-f-]{36})(\/.*)?$/i);
  if (!match) return new Response("Not found", { status: 404 });
  if (!match[2]) return Response.redirect(`${url.origin}/preview/${match[1]}/`, 301);

  const site = await loadSite(env, match[1]);
  if (!site) return new Response("Preview not found", { status: 404, headers: PREVIEW_HEADERS });

  let path = decodeURIComponent(match[2].slice(1)).toLowerCase();
  if (path === "" || path.endsWith("/")) path += "index.html";
  // Web apps: only the browser files are shown, never the server code.
  const root = site.webRoot ?? "";
  if (!site.files[root + path] && !site.assets[path] && site.files[`${root}${path}.html`]) path += ".html";

  const asset = site.assets[path];
  if (asset) {
    const stored = await readStoredFile(env, site.sessionId, asset.fileId);
    if (!stored.value) return new Response("Not found", { status: 404, headers: PREVIEW_HEADERS });
    return new Response(stored.value, { headers: { ...PREVIEW_HEADERS, "content-type": asset.mime } });
  }

  const content = site.files[root + path];
  if (content === undefined) return new Response("Not found", { status: 404, headers: PREVIEW_HEADERS });
  const ext = path.split(".").pop() ?? "";
  const body = ext === "html" ? withWatermark(content, request.headers.get("sec-fetch-dest") === "document") : content;
  return new Response(body, { headers: { ...PREVIEW_HEADERS, "content-type": CONTENT_TYPES[ext] ?? "application/octet-stream" } });
}
