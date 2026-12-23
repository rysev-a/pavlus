import { documentPath } from "../frontend/paths.ts";
import { route as compileRoutes } from "@pavlus/server/routing";
import { pages } from "../pages.mjs";
import { sections } from "../examples/development/products/pages.js";

import { languages } from "../frontend/languages.ts";
export { languages };
export const prefix = (lang) => (lang === "en" ? "" : lang + "/");
const publicTables = ["products", "shops"];
const adminTables = ["users", "roles", "permissions"];
const shopPages = [...publicTables, ...adminTables.map(name => "admin/" + name)];
const directoryPages = sections.flatMap(section => section.pages.map(page => ({
  path: section.prefix + "/" + page.path,
  table: page.table,
})));
const tables = new Set([...publicTables, ...adminTables, ...directoryPages.map(page => page.table)]);
export const catalogApi = Array.from(tables, name => "api/" + name);
// Earlier exercises keep their own markup when the finished shop changes.
const previews = [
  { folder: "app/step-3/", file: "catalog.html", pages: publicTables },
  { folder: "app/step-4/", file: "admin-demo.html", pages: shopPages },
  { folder: "app/", file: "shop-demo.html", pages: shopPages },
  { folder: "", file: "directory-demo.html", pages: directoryPages.map(page => page.path) },
];
export const catalogRoutes = previews.flatMap(({ folder, pages }) =>
  pages.map(page => folder + page),
);

// Use the same table in the Pavlus server, the static exporter and preview.
// Only registered pages can become filenames. The exercise owns its suffix.
const table = {};
const targets = new Map();
for (const lang of Object.keys(languages)) {
  const dir = prefix(lang);
  function register(path, target) {
    const key = dir + path;
    table["GET /" + key] = key || "home";
    targets.set(table["GET /" + key], target);
  }
  function directory(path) {
    const key = (dir + path).slice(0, -1);
    table["GET /" + key] = key;
    targets.set(key, { redirect: key + "/" });
  }
  const home = { lang, page: "index.html", path: "" };
  register("", home);
  if (!dir) {
    for (const api of catalogApi) register(api, { api });
  }
  if (dir) directory("");
  for (const page of pages) {
    if (page === "index.html") continue;
    const path = documentPath(page);
    register(path, { lang, page, path });
    register(path + "/", { redirect: dir + path });
  }
  for (const path of ["docs/compiler", "docs/compiler/"])
    register(path, { redirect: dir + "docs", hash: "#part1" });
  for (const { folder, file, pages } of previews) {
    for (const page of pages) {
      const path = folder + page;
      register(path, { lang, path, catalog: true, folder, file });
      register(path + "/", { redirect: dir + path });
    }
  }
  for (const path of ["app/suppliers", "app/suppliers/"])
    register(path, { redirect: dir + "app/shops" });
  // The standalone DevTools preview is shared by all locales.
  const panel = "docs/devtools/panel";
  if (!dir) register(panel, { lang, path: panel, panel: true });
  else register(panel, { redirect: panel });
  register(panel + "/", { redirect: panel });
  for (const suffix of ["", "/", "/*"]) {
    register("docs/guide/routing" + suffix, {
      lang,
      page: "routing.html",
      path: "docs/routing",
    });
    register("ui-kit" + suffix, { lang, kit: "/" });
  }
}
const router = compileRoutes(table, { trailingSlash: "strict" });

export function route(path, method = "GET") {
  const match = router.match(method, "/" + path);
  if (match.kind !== "match") return;
  const target = targets.get(match.id);
  if (!target.kit) return target;
  const name = path.slice(prefix(target.lang).length);
  return { ...target, kit: name.slice("ui-kit".length) || "/", path: name };
}

export function app(message) {
  if (message.id !== "page.request") return [];
  const target = route(message.payload.path, message.payload.method);
  return [
    {
      plugin: "site",
      type: !target
        ? "pass"
        : target.redirect !== undefined
          ? "redirect"
          : "render",
      target,
      id: message.payload.id,
    },
  ];
}
