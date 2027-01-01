# Cyavo

- A push to `claude/intelligent-cray-5k63rq` goes live on Cloudflare within about a minute.
- **Keep the test version in step.** After every change to `public/`, `src/`, `wrangler.toml` or `testversion/`, also after changes the owner made on GitHub: run `npm run testversion` and republish all files of `dist/testversion` (without `js/legal.js`) to the artifact "Cyavo Testversion" (slug `6bf82d83-ccf4-4d8c-a5e2-2128dba1baa1`), keeping its declared capabilities (`sample` with images, `downloads`, `ui` claims all, `db` readable by the owner only). Copy the files to a folder the session may publish from first if needed.
- Status of builds in the test version: `db_list` of collection `builds` (`seenAt` is refreshed every minute while the page is open and a website is being built), and `db_get` of `log/claude` (which model answered, duration, errors).
- New server features that use something a browser does not have (another Cloudflare binding, another external service) need a stand-in in `testversion/`.
