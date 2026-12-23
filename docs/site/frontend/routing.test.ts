import { documentPath } from "./paths.ts";
import { describe, expect, it } from "vitest";
import { pages } from "../pages.mjs";
import { app, route } from "../server/site.mjs";
import { siteApp } from "./site-app.ts";
import { flowApp } from "./flow-app.ts";
import { sections } from "../examples/development/products/pages.js";
import { columns } from "../examples/development/products/columns.js";

describe("site routing", () => {
  for (const lang of ["en", "ru"]) {
    it("resolves all 14 shop URLs by their full path in " + lang, () => {
      const dir = lang === "en" ? "" : lang + "/";
      const paths = new Map<string, string>();
      for (const section of sections) {
        for (const page of section.pages) {
          const path = section.prefix + "/" + page.path;
          paths.set(path, page.table);
          expect(route(dir + path)).toEqual({ lang, path, catalog: true, folder: "", file: "directory-demo.html" });
          expect(route(dir + path + "/")).toEqual({ redirect: dir + path });
          expect(route("api/" + page.table)).toEqual({ api: "api/" + page.table });
          expect(columns).toHaveProperty(page.table);
        }
      }
      expect(paths.size).toBe(14);
      expect(paths.get("market/users")).toBe("customers");
      expect(paths.get("admin/auth/users")).toBe("users");
      expect(paths.get("market/shops")).toBe("shops");
      expect(paths.get("admin/auth/roles")).toBe("roles");
      expect(route(dir + "admin/stock/users")).toBeUndefined();
    });
    it("resolves all published documents and nested routes for " + lang, () => {
      const dir = lang === "en" ? "" : lang + "/";
      expect(route(dir)).toMatchObject({ lang, path: "" });
      for (const page of pages) {
        const path = dir + documentPath(page);
        expect(route(dir + "docs/" + page, "HEAD")).toBeUndefined();
        expect(route(path, "HEAD")).toMatchObject({
          lang,
          page: page === "index.html" ? "docs.html" : page,
        });
      }
      for (const suffix of ["", "/"])
        expect(route(dir + "docs/compiler" + suffix)).toEqual({
          redirect: dir + "docs",
          hash: "#part1",
        });
      expect(route(dir + "index.html")).toBeUndefined();
      expect(route(dir + "docs/guide/routing/books/time/notes")).toEqual(
        route(dir + "docs/routing"),
      );
      for (const path of ["app/products", "app/shops", "app/admin/users", "app/admin/roles", "app/admin/permissions"]) {
        expect(route(dir + path)).toEqual({ lang, path, catalog: true, folder: "app/", file: "shop-demo.html" });
        expect(route(dir + path + "/")).toEqual({ redirect: dir + path });
      }
      expect(route(dir + "app/step-3/shops")).toMatchObject({ file: "catalog.html" });
      expect(route(dir + "app/step-3/admin/users")).toBeUndefined();
      expect(route(dir + "app/step-4/admin/users")).toMatchObject({ file: "admin-demo.html" });
      expect(route(dir + "app/suppliers")).toEqual({ redirect: dir + "app/shops" });
      expect(route(dir + "app/shops", "POST")).toBeUndefined();
      expect(route(dir + "app/unknown")).toBeUndefined();
      expect(route(dir + "ui-kit/blocks/tasks")).toMatchObject({
        lang,
        kit: "/blocks/tasks",
      });
    });
  }
  it("shares the catalog API between languages and keeps it separate from page routes", () => {
    for (const resource of ["products", "shops", "users", "roles", "permissions"]) {
      const path = "api/" + resource;
      expect(route(path)).toEqual({ api: path });
      expect(route(path, "HEAD")).toEqual(route(path));
      expect(route(path, "POST")).toBeUndefined();
      expect(route("ru/" + path)).toBeUndefined();
      expect(route("app/" + resource + ".json")).toBeUndefined();
    }
    expect(route("api/unknown")).toBeUndefined();
  });
  it("routes the shared DevTools preview only on its clean path", () => {
    expect(route("docs/devtools/panel")).toMatchObject({ panel: true });
    expect(route("docs/devtools/panel.html")).toBeUndefined();
  });
  it("passes assets, unknown paths and unsupported methods through", () => {
    for (const path of [
      "docs/assets/logo.svg",
      "docs/no.html",
      "docs/%ZZ",
      "docs/guide/routingX",
      "fr/docs/docs.html",
      "es/docs/intro",
      "es/ui-kit",
    ]) {
      expect(
        app({ id: "page.request", payload: { id: 5, path } }),
      ).toMatchObject([{ type: "pass", id: 5 }]);
    }
    expect(route("docs/intro.html", "POST")).toBeUndefined();
  });
  it("preserves the lesson, search and fragment in language links", () => {
    const payload = {
      path: "/pavlus/ru/docs/guide/routing/books/time",
      search: "?page=2",
      hash: "#note",
    };
    expect(siteApp({ id: "route", payload })).toMatchObject([
      {
        plugin: "navigation",
        type: "sync",
        lesson: "guide/routing/books/time",
        search: "?page=2",
        hash: "#note",
      },
    ]);
    expect(siteApp({ id: "link", payload: "/ru/" })).toEqual([
      { plugin: "router", type: "navigate", url: "/ru/" },
    ]);
  });
  it("starts a fresh trace after completion and resumes paused traces", () => {
    for (const [state, type] of [
      [{ playing: true }, "pause"],
      [{ finished: true }, "capture"],
      [{ capture: true }, "capture"],
      [{}, "play"],
    ] as const) {
      expect(
        flowApp({ id: "toggle", payload: { ...state, position: 8 } })[0].type,
      ).toBe(type);
    }
  });
});
