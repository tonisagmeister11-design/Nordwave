// Shows a built website in the test version. There is no server here that could deliver its files one by one,
// so every page is put together with its styles, scripts and images, and links are followed by this code.
import { loadSite } from "../src/build";

const HOST = "https://preview.cyavo.test/";

/** Runs inside the website's frame: links, images and addresses that only exist in this build. */
function runtime(data) {
  let current = new URL(data.url);
  const resolve = (ref) => {
    try {
      const url = new URL(String(ref), current);
      return url.origin === current.origin ? url : null;
    } catch {
      return null;
    }
  };
  const fileOf = (ref) => {
    const url = ref && resolve(ref);
    return url ? data.files[decodeURIComponent(url.pathname.slice(1)).toLowerCase()] : undefined;
  };
  const inCss = (css) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _, ref) => (fileOf(ref) ? `url("${fileOf(ref)}")` : all));
  const scrollTo = (hash) => {
    let target = null;
    try {
      target = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
      /* not a valid address */
    }
    if (target) target.scrollIntoView();
    else if (hash === "" || hash === "#" || hash === "#top") window.scrollTo({ top: 0 });
  };
  const go = (ref) => {
    const url = resolve(ref);
    if (!url) return void window.open(String(ref), "_blank", "noopener");
    if (url.pathname === current.pathname && url.search === current.search && (url.hash || String(ref).startsWith("#"))) {
      const changed = url.hash !== current.hash;
      current = url;
      scrollTo(url.hash);
      if (changed) window.dispatchEvent(new Event("hashchange"));
      return;
    }
    parent.postMessage({ cyavoPreview: url.pathname + url.search + url.hash }, "*");
  };

  const address = {
    assign: go,
    replace: go,
    reload: () => go(current.pathname + current.search),
    toString: () => current.href,
  };
  for (const key of ["href", "search", "pathname", "hash", "origin", "host", "hostname", "protocol"]) {
    Object.defineProperty(address, key, {
      get: () => current[key],
      set: (value) => {
        if (key === "href") return go(value);
        const url = new URL(current);
        url[key] = value;
        go(key === "hash" ? url.hash || "#" : url.href);
      },
    });
  }
  window.__cyavo = {
    get location() {
      return address;
    },
    set location(value) {
      go(value);
    },
  };

  for (const name of ["pushState", "replaceState"]) {
    history[name] = (_state, _title, url) => {
      const next = url != null && resolve(url);
      if (next) current = next;
    };
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const ref = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    const url = resolve(ref) ?? (ref.startsWith(document.baseURI.replace(/[^/]*$/, "")) ? resolve(ref.slice(document.baseURI.replace(/[^/]*$/, "").length)) : null);
    if (!url) return realFetch(input, init);
    const path = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
    if (data.files[path]) return realFetch(data.files[path]);
    return data.texts[path] === undefined ? new Response("Not found", { status: 404 }) : new Response(data.texts[path]);
  };

  // Images that scripts add later.
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", { ...source, set(value) { source.set.call(this, fileOf(value) ?? value); } });
  const fix = (node) => {
    if (node.nodeType !== 1) return;
    for (const name of ["src", "poster", "href", "xlink:href"]) {
      if (name.endsWith("href") && !/^(image|use|link)$/i.test(node.localName)) continue;
      const file = fileOf(node.getAttribute(name));
      if (file) node.setAttribute(name, file);
    }
    if (node.hasAttribute("srcset")) node.removeAttribute("srcset");
    const style = node.getAttribute("style");
    if (style && style.includes("url(") && inCss(style) !== style) node.setAttribute("style", inCss(style));
  };
  new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) {
      if (type === "attributes") fix(target);
      for (const node of addedNodes) {
        fix(node);
        node.querySelectorAll?.("[src],[srcset],[poster],[style*='url('],image,use").forEach(fix);
      }
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "srcset", "poster", "style"] });

  addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented) return;
    const ref = link.getAttribute("href");
    if (/^(mailto|tel|sms|javascript|data|blob):/i.test(ref)) return;
    event.preventDefault();
    go(ref);
  });
  addEventListener("submit", (event) => {
    const form = event.target;
    const url = resolve(form.getAttribute("action") ?? "");
    if (event.defaultPrevented || !url) return;
    event.preventDefault();
    if ((form.getAttribute("method") ?? "get").toLowerCase() !== "get") return;
    url.search = new URLSearchParams([...new FormData(form)].filter(([, value]) => typeof value === "string")).toString();
    go(url.href);
  });
  addEventListener("load", () => current.hash && scrollTo(current.hash));
}

/** Scripts that read or change the address of the page get the one of the website, not of its frame. */
const withAddress = (code) =>
  code
    .replace(/(?<![\w$.])(?:window|document|self|globalThis|top)\.location\b/g, "__cyavo.location")
    .replace(/(?<![\w$.'"`/-])(?<!(?:const|let|var|function)\s+)location(?=\s*\.\s*(?:href|search|pathname|hash|origin|hostname|host|protocol|assign|replace|reload)\b)/g, "__cyavo.location")
    .replace(/(?<![\w$.'"`/-])(?<!(?:const|let|var)\s+)location(?=\s*=\s*['"`])/g, "__cyavo.location");

/** Large photos are made smaller, only for showing them here. */
async function dataUrl(blob) {
  if (blob.size > 700_000 && /^image\/(jpeg|png|webp)$/.test(blob.type)) {
    try {
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
    } catch {
      /* use the original */
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const forScript = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");

export function createPreviews(serve, env) {
  const cache = new Map();

  /** All files a browser would load, by their path on the website. */
  const filesOf = async (orderId) => {
    const site = await loadSite(env, orderId);
    if (!site) return null;
    const known = cache.get(orderId);
    if (known?.builtAt === site.builtAt) return known;
    const root = site.webRoot ?? "";
    const files = {};
    const texts = {};
    for (const [path, content] of Object.entries(site.files)) {
      if (!path.startsWith(root)) continue;
      const name = path.slice(root.length);
      if (name.endsWith(".svg")) files[name] = `data:image/svg+xml,${encodeURIComponent(content)}`;
      else texts[name] = content;
    }
    for (const path of Object.keys(site.assets)) {
      const response = await serve(`/preview/${orderId}/${path}`);
      if (response.ok) files[path] = await dataUrl(new Blob([await response.arrayBuffer()], { type: response.headers.get("content-type") }));
    }
    const entry = { builtAt: site.builtAt, files, texts };
    cache.set(orderId, entry);
    return entry;
  };

  const pageOf = async (orderId, address) => {
    const site = await filesOf(orderId);
    const url = new URL(address, HOST);
    const response = await serve(`/preview/${orderId}${url.pathname}`);
    const html = await response.text();
    if (!site || !response.ok) return `<!doctype html><p style="font:16px system-ui;padding:24px">${response.status === 404 ? "Not found" : "Error"}</p>`;

    if (url.pathname.endsWith("/")) url.pathname += "index.html";
    const pathOf = (ref, base = url) => {
      try {
        const target = new URL(ref, base);
        return target.origin === url.origin ? decodeURIComponent(target.pathname.slice(1)).toLowerCase() : null;
      } catch {
        return null;
      }
    };
    const css = (text, base) =>
      text
        .replace(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?([^;]*);/g, (all, ref, media) => {
          const path = pathOf(ref, base);
          if (!path || site.texts[path] === undefined) return all;
          const inner = css(site.texts[path], new URL(ref, base));
          return media.trim() ? `@media ${media.trim()}{${inner}}` : inner;
        })
        .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _, ref) => {
          const file = site.files[pathOf(ref, base)];
          return file ? `url("${file}")` : all;
        });

    const page = new DOMParser().parseFromString(html, "text/html");
    for (const link of page.querySelectorAll('link[rel~="stylesheet"][href]')) {
      const ref = link.getAttribute("href");
      const path = pathOf(ref);
      if (!path || site.texts[path] === undefined) continue;
      const style = page.createElement("style");
      if (link.media) style.media = link.media;
      style.textContent = css(site.texts[path], new URL(ref, url));
      link.replaceWith(style);
    }
    for (const style of page.querySelectorAll("style")) style.textContent = css(style.textContent, url);
    for (const node of page.querySelectorAll("[src],[poster],image,link[href]")) {
      if (node.localName === "script" || node.localName === "iframe") continue;
      for (const name of ["src", "poster", "href", "xlink:href"]) {
        const ref = node.getAttribute(name);
        const file = ref && site.files[pathOf(ref)];
        if (file) node.setAttribute(name, file);
      }
    }
    for (const node of page.querySelectorAll("[srcset]")) node.removeAttribute("srcset");
    for (const node of page.querySelectorAll("[style*='url(']")) node.setAttribute("style", css(node.getAttribute("style"), url));
    for (const node of page.querySelectorAll("*")) {
      for (const { name, value } of [...node.attributes]) if (name.startsWith("on")) node.setAttribute(name, withAddress(value));
    }
    for (const script of page.querySelectorAll("script")) {
      if (script.type && !/javascript|module/.test(script.type)) continue;
      const ref = script.getAttribute("src");
      const path = ref && pathOf(ref);
      if (ref && (!path || site.texts[path] === undefined)) continue;
      // Written into the page a script can't wait by itself: one with "defer" moves to the end.
      const late = ref && (script.defer || script.async) && script.type !== "module";
      script.textContent = withAddress(ref ? site.texts[path] : script.textContent).replace(/<(?=\/script|!--)/gi, "\\x3c");
      for (const name of ["src", "defer", "async", "integrity", "crossorigin"]) script.removeAttribute(name);
      if (late) page.body.append(script);
    }
    const start = page.createElement("script");
    start.textContent = `(${runtime})(${forScript({ url: url.href, files: site.files, texts: site.texts })})`;
    page.head.prepend(start);
    return `<!doctype html>${page.documentElement.outerHTML}`;
  };

  /** Fills a frame, and follows the links that are clicked in it. Each page gets a new frame, so the back button leaves the preview. */
  return async function show(frame, address) {
    const [, orderId, path] = address.match(/^\/preview\/([0-9a-f-]{36})(\/.*)?$/i);
    const html = await pageOf(orderId, path || "/");
    const next = frame.cloneNode(false);
    next.setAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-modals allow-popups-to-escape-sandbox");
    next.srcdoc = html;
    const onMessage = (event) => {
      if (!next.isConnected) return removeEventListener("message", onMessage);
      if (event.source !== next.contentWindow || typeof event.data?.cyavoPreview !== "string") return;
      removeEventListener("message", onMessage);
      show(next, `/preview/${orderId}${event.data.cyavoPreview}`);
    };
    addEventListener("message", onMessage);
    frame.replaceWith(next);
  };
}
