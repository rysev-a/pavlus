// @ts-check
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pages as DOCS_PAGES } from "../../docs/site/pages.mjs";
import { pavlus } from "@pavlus/client/vite";

// GitHub Pages serves a project site from /<repo>/, so the workflow builds
// with UI_KIT_BASE=/pavlus/. Locally it is "/".
const base = process.env.UI_KIT_BASE ?? "/";

/**
 * The sizes of the Theming page. The admin-app stylesheet states font sizes and
 * the heights of controls in px; here every font size becomes
 * `calc(Npx * var(--k-text, 1))` and every control height or width
 * (24, 28, 32, 36 and 40 px) `calc(Npx * var(--k-ui, 1))`, as the file is
 * loaded. With the variables unset it is the same stylesheet. The source file
 * stays what the admin-app uses.
 */
const CONTROL = new Set(["24", "28", "32", "36", "40"]);
export const scaleCss = (css) =>
  css
    .replace(
      /font-size:\s*(\d+(?:\.\d+)?)px/g,
      (_m, n) => `font-size: calc(${n}px * var(--k-text, 1))`,
    )
    .replace(
      /(?<![\w-])((?:min-)?(?:height|width)):\s*(\d+)px/g,
      (m, prop, n) =>
        CONTROL.has(n) ? `${prop}: calc(${n}px * var(--k-ui, 1))` : m,
    );

const scaleSizes = () => ({
  name: "ui-kit:scale-sizes",
  enforce: "pre",
  transform(code, id) {
    const file = id.split("?")[0];
    if (!/ui-kit\/src\/(kit|(blocks|templates)\/[^/]+\/[^/]+)\.css$/.test(file))
      return null;
    return { code: scaleCss(code), map: null };
  },
});

// Vite compiles the kit's HTML and resolves its asset URLs before we put the
// shell under ui-kit/. Pages serves the same shell on deep links via 404.html.
const siteEntries = () => ({
  name: "pavlus:site-entries",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") this.error("Missing UI kit entry");
      for (const fileName of ["ui-kit/index.html", "404.html"])
        this.emitFile({ type: "asset", fileName, source: index.source });
      index.source = landingPage();
    },
  },
});

// Serve the same files locally and on the project site.
const routingBase = `${base}docs/guide/routing`;
/** @param {string} path */
const isRouting = (path) =>
  path === routingBase || path.startsWith(routingBase + "/");
/** @param {string} path */
const isKit = (path) =>
  path === base + "ui-kit" || path.startsWith(base + "ui-kit/");
const docsFile = (name) =>
  readFileSync(
    fileURLToPath(new URL(`../../docs/site/${name}`, import.meta.url)),
    "utf8",
  );

// Reuse the standalone docs index one directory higher. Only rebase its
// page links, keeping local fragments (including SVG references) on this page.
function landingPage() {
  return docsFile("index.html").replace(
    /(<a\b[^>]*?\shref=")([^"]+)"/g,
    (tag, start, href) => {
      if (href === "index.html") return start + './"';
      if (href === "../ui-kit") return start + 'ui-kit"';
      if (!DOCS_PAGES.includes(href.split("#")[0])) return tag;
      return start + "docs/" + href + '"';
    },
  );
}

// The offline index doubles as the landing page. In the published subdirectory
// Docs opens the reference and the brand always returns to the project root.
function publishedDoc(name) {
  return docsFile(name === "index.html" ? "docs.html" : name).replace(
    /<a [^>]*aria-label="Pavlus home"[^>]*>/,
    (link) => link.replace(/href="[^"]*"/, 'href="' + base + '"'),
  );
}

const previews = new Map([
  ["devtools/panel.html", "text/html; charset=utf-8"],
  ["devtools/panel.css", "text/css"],
  ["devtools/panel.js", "text/javascript"],
  ["devtools/preview.png", "image/png"],
  ["devtools/dock.png", "image/png"],
]);
const previewFile = (name) =>
  readFileSync(new URL("../../docs/site/" + name, import.meta.url));

const OVERVIEW = `<!doctype html>
<meta charset="utf-8">
<title>Pavlus — documentation</title>
<meta http-equiv="refresh" content="0; url=${base}docs/">
<link rel="canonical" href="${base}docs/">
<p><a href="${base}docs/">The documentation moved to ${base}docs/.</a></p>
`;
const assetsPath = base + "docs/pavlus-assets/";
const immutable = "public, max-age=31536000, immutable";
const staticAsset = (file) =>
  readFileSync(
    new URL("../../docs/site/pavlus-assets/" + file, import.meta.url),
  );
const isAsset = (path) =>
  path.startsWith(assetsPath) &&
  /^[0-9a-f]{64}-[\w.-]+\.(js|wasm)$/.test(path.slice(assetsPath.length));

const docsSite = () => ({
  name: "ui-kit:docs-site",
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (isAsset(path)) res.setHeader("Cache-Control", immutable);
      if (isRouting(path)) req.url = base + "docs/routing.html";
      else if (isKit(path)) req.url = base + "ui-kit/index.html";
      next();
    });
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? "";
      const path = url.split("?")[0];
      if (path.startsWith(assetsPath)) {
        const name = path.slice(assetsPath.length);
        if (
          !isAsset(path) ||
          !JSON.parse(docsFile("pavlus-assets/assets.json")).includes(name)
        ) {
          res.writeHead(404);
          return res.end();
        }
        res.writeHead(200, {
          "Content-Type": name.endsWith(".js")
            ? "text/javascript"
            : "application/wasm",
          "Cache-Control": immutable,
        });
        return res.end(staticAsset(name));
      }
      const rel = path.startsWith(base)
        ? path.slice(base.length)
        : path.slice(1);
      if (isKit(path)) {
        req.url = base + "index.html";
        return next();
      }
      let html;
      const page = rel.slice(5) + (rel.endsWith("/") ? "index.html" : "");
      if (rel.startsWith("docs/") && previews.has(page)) {
        res.writeHead(200, { "Content-Type": previews.get(page) });
        return res.end(previewFile(page));
      }
      if (rel === "" || rel === "index.html") html = landingPage();
      else if (isRouting(path)) html = publishedDoc("routing.html");
      else if (
        rel === "docs" ||
        (rel.startsWith("docs/") && DOCS_PAGES.includes(page + "/index.html"))
      ) {
        res.writeHead(302, { Location: path + "/" + url.slice(path.length) });
        return res.end();
      } else if (rel.startsWith("docs/") && DOCS_PAGES.includes(page))
        html = publishedDoc(page);
      else if (rel === "docs/overview" || rel === "docs/overview/")
        html = OVERVIEW;
      if (html === undefined) return next();
      res.setHeader("content-type", "text/html; charset=utf-8");
      // Keep the static guide free of the Vite HMR socket.
      if (page === "rust.html") return res.end(html);
      res.end(
        html.replace(
          "<head>",
          `<head><script type="module" src="${base}@vite/client"></script>`,
        ),
      );
    });
  },
  generateBundle() {
    for (const name of JSON.parse(docsFile("pavlus-assets/assets.json"))) {
      if (!isAsset(assetsPath + name))
        this.error("Invalid static asset " + name);
      this.emitFile({
        type: "asset",
        fileName: "docs/pavlus-assets/" + name,
        source: staticAsset(name),
      });
    }
    for (const name of previews.keys())
      this.emitFile({
        type: "asset",
        fileName: "docs/" + name,
        source: previewFile(name),
      });
    for (const name of DOCS_PAGES)
      this.emitFile({
        type: "asset",
        fileName: `docs/${name}`,
        source: publishedDoc(name),
      });
    this.emitFile({
      type: "asset",
      fileName: "docs/overview/index.html",
      source: OVERVIEW,
    });
  },
});

export default {
  base,
  // Compiles *.pavlus templates into pure render/diff functions.
  plugins: [scaleSizes(), pavlus(), siteEntries(), docsSite()],
  server: {
    // the Visual Builder demo of the coffee shop asks /crm-api for the generated
    // server (coffee-shop-app, port 3020) when its simulated backend is switched off
    proxy: {
      "/crm-api": {
        target: "http://127.0.0.1:3020",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/crm-api/, ""),
      },
    },
  },
  test: {
    // pages.ts finds the pages with import.meta.glob; a cached transform of it
    // would keep the list of files from the run that wrote the cache.
    fsModuleCache: false,
  },
};
