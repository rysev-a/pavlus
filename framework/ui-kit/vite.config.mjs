// @ts-check
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compilerRedirect, pages as DOCS_PAGES } from "../../docs/site/pages.mjs";
import { createServer } from "vite";
import { pavlus } from "@pavlus/client/vite";

import { documentPath } from "../../docs/site/frontend/paths.ts";
import { host } from "../../docs/site/server/host.mjs";
import { route, languages, prefix, catalogApi, catalogRoutes } from "../../docs/site/server/site.mjs";
import {
  documentPage,
  kitPage,
  labelsScript,
} from "../../docs/site/server/document.mjs";
const origin = process.env.SITE_ORIGIN ?? "https://pavlus.dev";
// The custom domain and local server both serve the site at the root.
const base = process.env.UI_KIT_BASE ?? "/";

function sitemap(address, paths) {
  const entries = [
    "",
    ...DOCS_PAGES.filter((name) => name !== "index.html").map(documentPath),
    ...paths.map((path) => "ui-kit" + (path === "/" ? "" : path)),
  ];
  const links = Object.keys(languages).flatMap((lang) =>
    entries.map((path) => new URL(base + prefix(lang) + path, address).href),
  );
  return (
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    links.map((url) => "<url><loc>" + url + "</loc></url>").join("") +
    "</urlset>"
  );
}

// Vite compiles the kit's HTML and resolves its asset URLs before we put the
// shell under ui-kit/. Pages serves the same shell on deep links via 404.html.
const siteEntries = () => ({
  name: "pavlus:site-entries",
  generateBundle: {
    order: "post",
    async handler(_options, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") this.error("Missing UI kit entry");
      const shell = String(index.source);
      const emit = (fileName, source) =>
        this.emitFile({ type: "asset", fileName, source });
      emit("404.html", shell);
      const loader = await createServer({
        root: fileURLToPath(new URL(".", import.meta.url)),
        configFile: false,
        plugins: [pavlus()],
        logLevel: "error",
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
      });

      try {
        const { renderKit, paths } = await loader.ssrLoadModule("/src/ssr.ts");
        for (const lang of Object.keys(languages)) {
          const dir = prefix(lang);
          if (dir) emit("docs/labels-" + lang + ".js", labelsScript(lang));
          const home = documentPage(landingPage(), route(dir), base, origin);
          if (dir) emit(dir + "index.html", home);
          else index.source = home;

          emit(
            dir + "docs/compiler/index.html",
            compilerRedirect(base + dir + "docs#part1", lang),
          );
          for (const path of catalogRoutes) {
            const name = dir + path;
            const target = route(name);
            emit(name + "/index.html", documentPage(docsFile(target.file), target, base, origin));
          }
          emit(dir + "app/suppliers/index.html",
            `<meta http-equiv="refresh" content="0;url=${base}${dir}app/shops">`);
          for (const page of DOCS_PAGES) {
            if (page === "index.html") continue;
            const name = dir + documentPath(page);
            const html = documentPage(
              publishedDoc(page, lang),
              route(name),
              base,
              origin,
            );
            emit(name + "/index.html", html);
          }
          for (const path of paths) {
            const name = dir + "ui-kit" + (path === "/" ? "" : path);
            emit(
              name + "/index.html",
              kitPage(shell, route(name), base, origin, renderKit).html,
            );
          }
        }
        for (const api of catalogApi) emit(api, catalogResponse(api));
        emit("sitemap.xml", sitemap(origin, paths));
      } finally {
        await loader.close();
      }
    },
  },
});

// Serve the same files locally and on the project site.
const docsFile = (name) =>
  readFileSync(
    fileURLToPath(new URL(`../../docs/site/${name}`, import.meta.url)),
    "utf8",
  );

function landingPage() {
  return docsFile("index.html").replace('href="index.html"', 'href="./"');
}

function publishedDoc(name, lang = "en") {
  return docsFile(name).replace(
    /<a [^>]*aria-label="Pavlus home"[^>]*>/,
    (link) =>
      link.replace(/href="[^"]*"/, 'href="' + base + prefix(lang) + '"'),
  );
}

const catalogResponse = (api) => docsFile("examples/development/products/" + api);
const previews = new Map([
  ["devtools/inventory.json", "application/json"],
  ["devtools/orbit.json", "application/json"],

  ["devtools/panel.css", "text/css"],
  ["devtools/panel.js", "text/javascript"],
  ["devtools/preview.png", "image/png"],
  ["devtools/dock.png", "image/png"],
]);
const previewFile = (name) =>
  readFileSync(new URL("../../docs/site/" + name, import.meta.url));

function panelPage() {
  return docsFile("devtools/panel.html").replace(
    /(href|src)="panel\./g,
    `$1="${base}docs/devtools/panel.`,
  );
}

// Avoid Vite falling back to the UI kit shell for retired document URLs.
// The preview server still resolves clean routes to index files internally.
function rejectRetiredPaths(req, res, next) {
  const path = (req.url ?? "").split("?")[0];
  if (
    path.startsWith(base) &&
    /^(?:es(?:\/|$)|docs\/labels-es\.js$|(?:ru\/)?(?:index|docs\/.*)\.html$)/.test(
      path.slice(base.length),
    )
  ) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Page not found");
  }
  next();
}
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
    server.middlewares.use(rejectRetiredPaths);
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      const target = route(path.slice(base.length));
      if (target?.redirect !== undefined) {
        res.writeHead(308, {
          Location: base + target.redirect + req.url.slice(path.length) + (target.hash ?? ""),
        });
        return res.end();
      }
      if (target?.api) res.setHeader("Content-Type", "application/json; charset=utf-8");
      else if (target?.kit)
        req.url =
          base +
          prefix(target.lang) +
          "ui-kit" +
          target.kit.replace(/\/$/, "") +
          "/index.html";
      else if (target?.path)
        req.url = base + prefix(target.lang) + target.path + "/index.html";
      if (isAsset(path)) res.setHeader("Cache-Control", immutable);

      next();
    });
  },
  configureServer(server) {
    server.middlewares.use(rejectRetiredPaths);
    const address =
      process.env.SITE_ORIGIN ??
      "http://localhost:" + server.config.server.port;
    const serve = host(server, base, async (target, url) => {
      if (target.api) return { json: catalogResponse(target.api) };
      if (target.panel) return { html: panelPage() };
      if (target.catalog)
        return { html: documentPage(docsFile(target.file), target, base, address) };
      if (target.kit) {
        const { renderKit, styles } = await server.ssrLoadModule("/src/ssr.ts");
        const shell = await server.transformIndexHtml(
          url,
          readFileSync(new URL("./index.html", import.meta.url), "utf8"),
        );
        return kitPage(
          shell.replace(
            "</head>",
            () => `<noscript><style>${styles}</style></noscript></head>`,
          ),
          target,
          base,
          address,
          renderKit,
        );
      }
      const source = target.path
        ? publishedDoc(target.page, target.lang)
        : landingPage();
      const html = documentPage(source, target, base, address);
      return {
        html:
          target.page === "rust.html"
            ? html
            : html.replace(
                "<head>",
                `<head><script type="module" src="${base}@vite/client"></script>`,
              ),
      };
    });
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "/").split("?")[0];
      if (!path.startsWith(base)) return next();
      const rel = path.slice(base.length).replace(/^ru\//, "");
      if (path === base + "sitemap.xml") {
        server
          .ssrLoadModule("/src/ssr.ts")
          .then(({ paths }) => {
            res.writeHead(200, {
              "Content-Type": "application/xml; charset=utf-8",
            });
            res.end(sitemap(address, paths));
          })
          .catch(next);
        return;
      }
      const labels = /^docs\/labels-(ru)\.js$/.exec(rel);
      if (labels) {
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
        });
        return res.end(labelsScript(labels[1]));
      }
      const asset = base + rel;
      if (asset.startsWith(assetsPath)) {
        const name = asset.slice(assetsPath.length);
        if (
          !isAsset(asset) ||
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
      const page = rel.slice(5) + (rel.endsWith("/") ? "index.html" : "");
      if (rel.startsWith("docs/") && previews.has(page)) {
        res.writeHead(200, { "Content-Type": previews.get(page) });
        return res.end(previewFile(page));
      }
      serve(req, res, next);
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
    this.emitFile({
      type: "asset",
      fileName: "docs/devtools/panel/index.html",
      source: panelPage(),
    });
    for (const name of previews.keys())
      this.emitFile({
        type: "asset",
        fileName: "docs/" + name,
        source: previewFile(name),
      });
  },
});

export default {
  base,
  // Source tabs show the original CSS, including during catalog tests.
  test: { css: { include: /\.css/ } },
  // Compiles *.pavlus templates into pure render/diff functions.
  plugins: [pavlus(), siteEntries(), docsSite()],
};
