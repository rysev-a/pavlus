import { expect, test } from "vitest";
import { dirname, join } from "node:path/posix";
import { dispatch, initialState, select } from "../app.ts";
import { catalog, route, sections } from "../catalog.ts";
import { demoLabels, describe, language } from "../locale.ts";
import { codeFor, sources } from "../files.ts";

test("the three galleries have unique addresses and independent state keys", () => {
  expect(new Set(catalog.map((e) => e.slug)).size).toBe(catalog.length);
  expect(
    sections.map((s) => select(initialState("/pavlus/", s.path)).items.length),
  ).toEqual([12, 5, 2]);
  expect(select(initialState("/", "/missing")).section).toBeUndefined();
});

test.each(catalog)(
  "render and copy $path with all its local imports",
  (entry) => {
    const { demo, path, section, slug } = entry;
    expect(route(path + "/").current).toBe(entry);
    expect(demo.view.render(demo.initial).length).toBeGreaterThan(0);
    expect(demo.view.diff(demo.initial, demo.initial)).toEqual([]);
    const files = sources(entry);
    const names = files.map((f) => f.path);
    expect(names[0]).toBe(section + "/" + slug + ".pavlus");
    expect(names).toContain("main.ts");
    expect(new Set(names).size).toBe(names.length);
    for (const [index, file] of files.entries()) {
      const code = codeFor(entry, index);
      expect(code.path).toBe(file.path);
      expect(code.tokens.map((t) => t.text).join("")).toBe(file.text);
      for (const [, relative] of file.text.matchAll(
        /(?:import|from)\s+["'](\.[^"']+)["']/g,
      )) {
        expect(names).toContain(join(dirname(file.path), relative));
      }
    }
  },
);

test("filtering preserves the site base and the example state", () => {
  const state = initialState("/pavlus/", "/blocks");
  const items = select({ ...state, query: " TASK " }).items;
  expect(items.map((i) => i.href)).toEqual(["/pavlus/ui-kit/blocks/tasks"]);
  expect(items[0].data).toMatchObject(state.demos.tasks);
});

test("a nested task updates only its dashboard and reset targets that preview", () => {
  const state = initialState("/", "/templates/dashboard");
  const before = structuredClone(state.demos);
  const effects = dispatch({ id: "demo.dashboard.tasks.task.2.toggle" }, state);
  expect(effects).toMatchObject([
    {
      plugin: "store",
      type: "merge",
      path: "demos.dashboard.tasks",
      value: { done: 3, percent: 100 },
    },
  ]);
  expect(state.demos).toEqual(before);
  expect(dispatch({ id: "reset" }, state)).toMatchObject([
    { type: "set", path: ["demos", "dashboard"], value: before.dashboard },
  ]);
});

test("language selection is bounded and keeps local input unchanged", () => {
  expect(language("es")).toBe("en");
  expect(language("ru")).toBe("ru");
  expect(language("unexpected")).toBe("en");
  const state = initialState("/", "/templates/settings");
  const before = structuredClone(state);
  expect(dispatch({ id: "site.language", payload: "en" }, state)).toEqual([]);
  expect(dispatch({ id: "site.language", payload: "ru" }, state)).toMatchObject([
    { plugin: "store", type: "merge", value: { lang: "ru", copy: "copy" } },
    {
      plugin: "browser",
      type: "language",
      lang: "ru",
      title: "Настройки рабочего пространства · UI-кит · Pavlus",
    },
  ]);
  expect(state).toEqual(before);
  expect(
    select({ ...state, path: "/", lang: "en", query: "button" }).items.map(
      (i) => i.slug,
    ),
  ).toEqual(["button"]);
  expect(
    select({ ...state, path: "/", lang: "ru", query: "ЗВЕЗД" }).items.map(
      (i) => i.slug,
    ),
  ).toEqual(["rating"]);
});

test.each(["ru"] as const)(
  "the %s gallery and ZIP share the same labels",
  (lang) => {
    for (const entry of catalog) {
      const state = initialState("/pavlus/", entry.path, lang);
      const { items, current } = select(state);
      expect(current).toEqual(describe(entry, lang));
      expect(current?.title).not.toBe(entry.title);
      expect(items[0].view.render(items[0].data).length).toBeGreaterThan(0);
      const [{ files }] = dispatch({ id: "download" }, state);
      expect(files).toEqual(sources(entry, demoLabels[lang]));
      const translated = sources(entry, demoLabels[lang]).find(
        (f) => f.path === "labels.ts",
      )!;
      const included = JSON.parse(
        translated.text.slice(
          translated.text.indexOf("{"),
          translated.text.lastIndexOf("}") + 1,
        ),
      );
      expect(included[entry.slug]).toEqual(demoLabels[lang][entry.slug]);
    }
  },
);
