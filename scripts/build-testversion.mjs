// Builds the test version into dist/testversion: the same website and the same server code (src/ and public/),
// but running completely in the browser and answered by the Claude usage of whoever opens it.
// It is published as a private page in Claude; see "Testversion" in README.md.
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "dist/testversion");
const LIVE = "https://cyavo.toni-sagmeister11.workers.dev";

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const config = readFileSync(join(ROOT, "wrangler.toml"), "utf8");
const setting = (name) => JSON.stringify(config.match(new RegExp(`^${name} = "(.*)"`, "m"))[1]);
const pricing = readFileSync(join(ROOT, "public/pricing.json"), "utf8");

const shims = {
  "@anthropic-ai/sdk": "claude.mjs",
  "cloudflare:workers": "cloudflare.mjs",
  "cloudflare:workflows": "cloudflare.mjs",
};
await build({
  entryPoints: [join(ROOT, "testversion/server.mjs")],
  outfile: join(OUT, "js/server.js"),
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  define: { __CHAT_MODEL__: setting("CHAT_MODEL"), __CHAT_EFFORT__: setting("CHAT_EFFORT"), __LIVE__: JSON.stringify(LIVE) },
  plugins: [
    {
      name: "testversion",
      setup(b) {
        b.onResolve({ filter: /^(@anthropic-ai\/sdk|cloudflare:work(ers|flows))$/ }, ({ path }) => ({ path: join(ROOT, "testversion", shims[path]) }));
        // Of the static files only the prices are requested by a script; the others are published as they are.
        b.onResolve({ filter: /generated\/static$/ }, () => ({ path: "static", namespace: "static" }));
        b.onLoad({ filter: /.*/, namespace: "static" }, () => ({
          contents: `export const STATIC_FILES = ${JSON.stringify({ "/pricing.json": { type: "application/json", body: pricing, base64: false } })}`,
        }));
      },
    },
  ],
});

for (const path of ["css", "js", "favicon.svg"]) cpSync(join(ROOT, "public", path), join(OUT, path), { recursive: true });

const SEARCH =
  "Private test version of the Cyavo website: dark landing page with blue-green waves, prices, and a full-screen chat in which an assistant advises on a website, builds a preview and shows an offer. Test payment only.";
let html = readFileSync(join(ROOT, "public/index.html"), "utf8");
const replace = (pattern, by) => {
  if (!pattern.test(html)) throw new Error(`index.html: ${pattern} not found`);
  html = html.replace(pattern, by);
};
replace(/<\/title>/, `</title>\n    <meta name="claude:search" content="${SEARCH}" />`);
replace(/(<script src=")(\/js\/i18n\.js")/, '$1/js/server.js"></script>\n    $1$2');
replace(/href="(\/\w+\.html)"/g, `href="${LIVE}$1" target="_blank" rel="noopener"`);
replace(/(href|src)="\/(css|js|favicon)/g, '$1="$2');
writeFileSync(join(OUT, "index.html"), html);
console.log("Built dist/testversion");
