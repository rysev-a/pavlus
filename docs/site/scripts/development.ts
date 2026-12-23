import { lessonDiff } from "./lesson-diff.ts";
import { buildTemplate as buildRoutedTemplates } from "../examples/development/routed/core/templating.js";
import { buildTemplate } from "../examples/development/layers/core/templating.js";
import { readFileSync } from "node:fs";
import { bundle } from "./bundle.ts";
import { asset, child, fragment, render } from "./components.ts";
import { codeLines, highlighted } from "./highlight.ts";
import { chrome, pre } from "./page.ts";
import { catalogApi } from "../server/site.mjs";

export const read = (file: string) =>
  readFileSync(new URL(file, import.meta.url), "utf8").trimEnd();
export const example = (file: string) => read("../examples/development/" + file);
export const code = (title: string, text: string, from = 1) =>
  fragment(pre(title, text, { lang: "ts", from }));

// Keep snippets in sync with the runnable files, including their line numbers.
export function excerpt(name: string, source: string, start: string, end?: string) {
  const offset = source.indexOf(start);
  const until = end ? source.indexOf(end, offset + 1) : source.length;
  if (offset < 0 || until < 0) throw Error("Missing excerpt in " + name);
  return code(
    name,
    source.slice(offset, until).trimEnd(),
    source.slice(0, offset).split("\n").length,
  );
}

export async function catalogPage(stage: "catalog" | "plain" | "shop" | "directory") {
  const { scripts } = await bundle("frontend/" + stage + ".ts");
  const css = stage === "plain" || stage === "catalog" ? example("products/catalog.css") : "";
  return example("products/" + stage + ".html")
    .replace(/<link rel="stylesheet" href="(?:app\/)?([\w-]+\.css)">/g,
      (_, name) => `<style>${example("products/" + name)}</style>`)
    .replace("</head>", () => css ? `<style>${css}</style></head>` : "</head>")
    .replace(/<script type="module" src="[^"]+"><\/script>\s*/g, "")
    .replace("</body>", () => scripts + "</body>");
}

function fileExplorer(
  groups: { name: string; files: string[] }[],
  initial: string,
  readSource: (path: string) => string,
  prefix = "",
  baseline?: Record<string, string>,
) {
  const folders = groups.map(({ name: folder, files }) => ({
    name: folder,
    files: files.map(name => {
      const path = folder + "/" + name;
      const previous = baseline?.[path];
      const status = !baseline ? "" : !previous ? "A" : readSource(previous) === readSource(path) ? "" : "M";
      return {
        name, path, status, label: status ? status + " · " + path : path,
        kind: folder.endsWith("api") ? "{}" : name.endsWith(".ts") ? "TS" : name.endsWith(".html") ? "<>" : name.endsWith(".css") ? "#" : "JS",
        active: path === initial ? "true" : "false",
      };
    }),
  }));
  function branches(parent: string): { path: string; tree: ReturnType<typeof child> }[] {
    return folders.filter(({ name }) => {
      const prefix = name.slice(0, name.lastIndexOf("/") + 1);
      const hasParent = folders.some(folder => folder.name + "/" === prefix);
      return (hasParent ? prefix : "") === parent;
    }).map(({ name, files }) => ({
      path: name,
      tree: child("file-folder", {
        name: name.slice(parent.length), files, nested: branches(name + "/"),
      }),
    }));
  }
  const sources = folders.flatMap(folder => folder.files).map(file => {
    const api = file.path.includes("api/");
    const source = readSource(file.path);
    const name = api ? "response.json" : file.name;
    const lines = file.status === "M" && baseline
      ? lessonDiff(name, readSource(baseline[file.path]), source)
      : codeLines(highlighted(name, source));
    const hidden = file.active === "true" ? "" : " hidden";
    return `<pre data-source="${file.path}" tabindex="0" aria-label="${file.path}"${hidden}><code class="hl">${lines}</code></pre>`;
  });
  return child("file-explorer", {
    roots: branches(""), folders, initial, sourceFiles: fragment(sources.join("")),
    pathId: prefix + "source-path",
    selectId: prefix + "shop-file-select",
    copyId: prefix + "copy-source",
  });
}

function coreLessons() {
  const core = (file: string) => example("core/" + file);
  const source = (file: string) => read("../../../framework/core/src/" + file);
  const app = core("app.js");
  const engine = core("engine.js");
  const main = core("main.js");
  const tests = core("core.test.ts");
  return {
    coreDeliver: excerpt("engine.js", engine, "  function deliver", "  for (const module of Object.values(plugins))"),
    coreEffect: excerpt("app.js", app, "export function toEffect", "export function search"),
    coreState: code("store.js", core("store.js")),
    coreSnapshot: excerpt("core.test.ts", tests, 'test("a write', 'test("one reply'),
    coreContract: excerpt("framework/core/src/types.ts", source("types.ts"), "export type AppFn", "/** Define"),
    coreSearch: excerpt("app.js", app, "export function search", "export function closeSearch"),
    coreConnect: excerpt("main.js", main, "function connect", "export function options"),
    coreClose: excerpt("app.js", app, "export function closeSearch", "export function countResults"),
    coreCount: excerpt("app.js", app, "export function countResults", "export function createHandler"),
    coreCompose: excerpt("app.js", app, "export function createHandler"),
    coreTest: excerpt("core.test.ts", tests, 'test("one reply', "for (const [name"),
    coreLoop: code("engine.js", engine),
    coreMain: code("main.js", main),
    coreFiles: fileExplorer([
      { name: "framework/core/src", files: ["mod.ts", "engine.ts", "types.ts", "plugins.ts", "typed.ts"] },
      { name: "core", files: ["main.js", "engine.js", "app.js", "store.js", "core.test.ts"] },
      { name: "search", files: ["app.js", "http.js", "timer.js"] },
      { name: "search/templates", files: ["search.html", "log.html", "search.js", "log.js"] },
      { name: "routed/core/helpers", files: ["dom.js"] },
    ], "framework/core/src/mod.ts", path => path.startsWith("framework/")
      ? source(path.slice("framework/core/src/".length)) : example(path), "core-"),
    coreCommand: fragment(pre("Terminal", "npm test -w @pavlus/docs -- examples/development/core")),
  };
}

function shopLessons() {
  const app = (name: string) => example("products/" + name);
  const layer = (file: string) => example("layers/" + file);
  const routed = (file: string) => example("routed/" + file);
  const routeApp = routed("app.js");
  const editor = app("editor.js");
  const routes = app("routes.js");
  const table = app("table.js");
  const html = app("plain.html");
  const styles = app("shop.css");
  const columns = app("columns.js");
  const pages = app("pages.js");
  const response = (name: string) => fragment(pre("GET /api/" + name + " · JSON", app("api/" + name)));
  const shopFiles = fileExplorer([
    { name: "app", files: ["index.html", "pages.js", "menu.js", "routes.js", "columns.js", "editor.js", "table.js", "shop.css", "menu.css"] },
    { name: "api", files: catalogApi.map(path => path.slice(4)) },
  ], "app/pages.js", path => app(path === "app/index.html" ? "directory.html" : path.replace(/^app\//, "")));
  const layerFiles = fileExplorer([
    { name: "layers", files: ["index.html", "main.js", "app.js", "table.html", "table.js"] },
    { name: "layers/core", files: ["engine.js", "templating.js"] },
    { name: "layers/core/helpers", files: ["dom.js", "store.js", "http.js"] },
    { name: "products/api", files: ["products"] },
  ], "layers/main.js", example, "layers-");
  return {
    routedFiles: fileExplorer([
      { name: "routed", files: ["index.html", "main.js", "app.js", "shop.css", "app.test.ts"] },
      { name: "routed/templates", files: ["layout.html", "menu.html", "table.html", "form.html", "layout.js", "menu.js", "table.js", "form.js"] },
      { name: "routed/core", files: ["engine.js", "templating.js"] },
      { name: "routed/core/helpers", files: ["dom.js", "store.js", "http.js", "router.js", "http.test.ts"] },
      { name: "routed/api", files: ["products", "shops"] },
    ], "routed/app.js", example, "routed-", {
      "routed/index.html": "layers/index.html",
      "routed/main.js": "layers/main.js",
      "routed/app.js": "layers/app.js",
      "routed/app.test.ts": "layers/app.test.ts",
      "routed/templates/table.html": "layers/table.html",
      "routed/templates/table.js": "layers/table.js",
      "routed/core/templating.js": "layers/core/templating.js",
      "routed/core/engine.js": "layers/core/engine.js",
      "routed/core/helpers/http.js": "layers/core/helpers/http.js",
      "routed/core/helpers/dom.js": "layers/core/helpers/dom.js",
      "routed/core/helpers/store.js": "layers/core/helpers/store.js",
      "routed/api/products": "products/api/products",
    }),
    routeEngine: code("core/engine.js", routed("core/engine.js")),
    routeHandler: code("core/helpers/router.js", routed("core/helpers/router.js")),
    routeRequest: fragment(pre("HTTP", '{ "type": "http", "payload": { "id": "load.products", "path": "products" } }')),
    routeHttp: code("core/helpers/http.js", routed("core/helpers/http.js")),
    routeStart: excerpt("app.js", routeApp, "export class Application", "  go(path)"),
    routePaths: excerpt("app.js", routeApp, "  go(path)", "  loaded(name, items)"),
    routeReply: excerpt("app.js", routeApp, "  loaded(name, items)", "  edit(index)"),
    routeTests: excerpt("app.test.ts", routed("app.test.ts"), 'test("saving a price'),
    routeCheck: fragment(pre("Terminal", "npm test -w @pavlus/docs -- examples/development/routed")),
    searchCheck: fragment(pre("Terminal", "npm test -w @pavlus/docs -- examples/development/search")),
    searchTemplate: fragment(pre("search.html", example("search/templates/search.html"))),
    searchApp: excerpt("app.js", example("search/app.js"), "import ", "  show(status"),
    searchShow: excerpt("app.js", example("search/app.js"), "  show(status"),
    searchTimer: code("timer.js", example("search/timer.js")),
    searchHttp: code("http.js", example("search/http.js")),
    searchEngine: code("engine.js", example("search/engine.js")),
    searchMain: code("main.js", example("search/main.js")),
    routeEdit: excerpt("app.js", routeApp, "  save({ index", "  cancel()"),
    editActions: excerpt("editor.js", editor, "    for (const [id", "    const frame"),
    editForm: excerpt("editor.js", editor, "  function form", "  draw();\n}"),
    tableTemplate: fragment(pre("table.html", layer("table.html"))),
    templatingExample: code("core/templating.js", layer("core/templating.js")),
    appLayer: code("app.js", layer("app.js")),
    engineLayer: code("core/engine.js", layer("core/engine.js")),
    mainLayer: code("main.js", layer("main.js")),
    storeLayer: code("core/helpers/store.js", layer("core/helpers/store.js")),
    httpLayer: code("core/helpers/http.js", layer("core/helpers/http.js")),
    domLayer: code("core/helpers/dom.js", layer("core/helpers/dom.js")),
    appTests: code("app.test.ts", layer("app.test.ts")),
    testCommand: fragment(pre("Terminal", "npm test -w @pavlus/docs -- examples/development/layers")),
    userData: response("users"),
    roleData: response("roles"),
    permissionData: response("permissions"),
    allColumns: code("columns.js", columns.slice(0, columns.indexOf("  customers:")) + "};"),
    adminLinks: fragment(pre("index.html", html.slice(html.indexOf("<nav"), html.indexOf("</nav>") + 6))),
    adminHtml: fragment(pre("index.html", html)),
    adminMatch: excerpt("routes.js", routes, "import ", "    pending = new"),
    adminFetch: excerpt("routes.js", routes, "    pending = new", "  for (const link of links)"),
    adminScript: code("routes.js", routes),
    plainView: code("plain.js", app("plain.js")),
    shopHtml: fragment(pre("index.html", app("shop.html"))),
    styledView: code("view.js", app("view.js")),
    styledRow: excerpt("table.js", table, "  const body", "  return table"),
    styledTable: code("table.js", table),
    shopRules: fragment(pre("shop.css", styles.slice(styles.indexOf(".public {"), styles.indexOf("@media")).trimEnd())),
    shopStyles: fragment(pre("shop.css", styles)),
    pageList: code("pages.js", pages),
    customerData: response("customers"),
    customerColumns: excerpt("columns.js", columns, "  customers:", "  orders:"),
    menuScript: code("menu.js", app("menu.js")),
    directoryHtml: fragment(pre("index.html", app("directory.html"))),
    menuStyles: fragment(pre("menu.css", app("menu.css"))),
    shopFiles, layerFiles,
  };
}

export async function developmentPage() {
  buildTemplate();
  buildRoutedTemplates();
  buildRoutedTemplates(new URL("../examples/development/search/", import.meta.url));
  const tables = example("products/tables.js");
  const router = example("products/router.js");
  const { scripts } = await bundle("frontend/development.ts");
  return chrome({
    title: "Application development from scratch",
    description:
      "Build a product catalog one feature at a time. Start with a button, an HTTP request and a table in plain JavaScript.",
    active: "development",
    css: asset("development.css") + example("routed/shop.css"),
    scripts,
    body: render("development", {
      productHtml: fragment(pre("index.html", example("products/index.html"))),
      productData: fragment(pre("GET /api/products · JSON", example("products/api/products"))),
      productScript: code("app.js", example("products/app.js")),
      productServer: fragment(pre("Terminal", "python3 -m http.server 8000 --bind 127.0.0.1")),
      tablesHtml: fragment(pre("tables.html", example("products/tables.html"))),
      shopData: fragment(pre("GET /api/shops · JSON", example("products/api/shops"))),
      createTable: code("grid.js", example("products/grid.js")),
      mountTable: excerpt("tables.js", tables, "import ", "const products ="),
      tableCalls: excerpt("tables.js", tables, "const products ="),
      tablesScript: code("tables.js", tables),
      catalogHtml: fragment(pre("app/products/index.html · app/shops/index.html", example("products/catalog.html"))),
      routeList: excerpt("router.js", router, "import ", "let pending"),
      showPage: excerpt("router.js", router, "let pending", "async function loadTable"),
      loadPage: excerpt("router.js", router, "async function loadTable", "for (const { link }"),
      navigatePage: excerpt("router.js", router, "for (const { link }"),
      routerScript: code("router.js", router),
      ...shopLessons(),
      ...coreLessons(),
    }),
  });
}
