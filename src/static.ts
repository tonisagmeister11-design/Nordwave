import { STATIC_FILES } from "./generated/static";

const decode = (base64: string): Uint8Array => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};

/** Serves the files from public/ that were bundled into the Worker at build time. */
export function serveStatic(request: Request, url: URL): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }
  let path = url.pathname;
  if (path.endsWith("/")) path += "index.html";
  let file = STATIC_FILES[path] ?? STATIC_FILES[`${path}.html`];
  let status = 200;
  if (!file) {
    file = STATIC_FILES["/404.html"];
    status = 404;
  }
  if (!file) return new Response("Not found", { status: 404 });

  const isHtml = file.type.startsWith("text/html");
  const headers = {
    "content-type": file.type,
    // Versioned files (?v=hash) never change, so they can be cached for a long time.
    "cache-control":
      isHtml || status !== 200
        ? "no-cache"
        : url.searchParams.has("v")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
    ...SECURITY_HEADERS,
  };
  const body = request.method === "HEAD" ? null : file.base64 ? decode(file.body) : file.body;
  return new Response(body, { status, headers });
}
