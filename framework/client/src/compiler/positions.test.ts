// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createApp } from "../core/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";
import { renderToString } from "../ssr/mod.ts";
import { compileToView } from "./mod.ts";

function fresh(view: ReturnType<typeof compileToView>, state: any) {
  const root = document.createElement("main");
  const dom = new DomPlugin();
  dom.mount(root, view, {
    state: state,
  });
  return root.innerHTML;
}

const item = (id: number, name = "row" + id, visible = false) => ({
  id,
  name,
  visible,
});
const a = item(1),
  b = item(2),
  c = item(3);

test.each([false, true])(
  "reorder before editing the final text, attribute and listener (hydration %s)",
  (hydrate) => {
    const view = compileToView(
      "ul\n  for row in rows key row.id\n    li(title=row.name @click=select(row.name)) {row.name}",
    );
    const prev = { rows: [a, b, c] };
    const next = { rows: [c, a, item(2, "edited")] };
    const host = document.createElement("main");
    if (hydrate) host.innerHTML = renderToString(view, prev);
    const dom = new DomPlugin();
    const clicks: unknown[] = [];
    const app = createApp({
      plugins: { dom },
      init: { id: "init" },
      getState: () => prev,
      app(m) {
        if (m.id === "init") return [DomPlugin.mount(host, view)];
        clicks.push(m.payload);
        return [];
      },
    });
    const original = host.querySelectorAll("li");
    const changes = [
      { type: "move", path: "rows", from: 2, to: 0 },
      { type: "set", path: "rows.2.name" },
    ] as const;
    const patches = view.diff(prev, next, changes);
    expect(patches).toEqual(view.diff(prev, next));
    expect(patches.map((p) => p.at)).toEqual([[0], [0, 2], [0, 2], [0, 2, 0]]);
    dom.update(host, structuredClone(patches));
    const current = host.querySelectorAll("li");
    expect(current[0]).toBe(original[2]);
    expect(current[2]).toBe(original[1]);
    expect(current[2].title).toBe("edited");
    expect(current[2].textContent).toBe("edited");
    current[2].click();
    expect(clicks).toEqual(["edited"]);
    app.dispose();
  },
);

test("conditional siblings use next widths and preserve empty text slots", () => {
  const view = compileToView(
    "div\n  if show\n    b before\n    if extra\n      i extra\n  span {name}\n  if tail\n    small {name}\n  strong {name}",
  );
  const host = document.createElement("main");
  const dom = new DomPlugin();
  let state = { show: false, extra: false, tail: true, name: "" };
  dom.mount(host, view, {
    state: state,
  });
  const text = host.querySelector("span")!.firstChild;
  for (const next of [
    { show: true, extra: true, tail: false, name: "x" },
    { show: true, extra: false, tail: true, name: "" },
    { show: false, extra: true, tail: true, name: "y" },
  ]) {
    const patches = view.diff(state, next);
    expect(patches.every((p) => p.at)).toBe(true);
    dom.update(host, patches);
    expect(host.innerHTML).toBe(fresh(view, next));
    expect(host.querySelector("span")!.firstChild).toBe(text);
    state = next;
  }
});

test("nested lists reorder both levels before a child edit and keep row identity", () => {
  const view = compileToView(
    "main\n  for group in groups key group.id\n    article\n      if group.visible\n        h2 Heading\n      ol\n        for row in group.rows key row.id\n          li {row.name}\n      footer {group.name}",
    { production: true },
  );
  const prev = {
    groups: [
      { ...a, rows: [a, b] },
      { ...b, rows: [a, b, c] },
    ],
  };
  const next = {
    groups: [
      {
        ...b,
        visible: true,
        name: "changed",
        rows: [item(3, "edited"), b, item(4), a],
      },
      { ...a, rows: [] },
    ],
  };
  const dom = new DomPlugin();
  const host = document.createElement("main");
  dom.mount(host, view, {
    state: prev,
  });
  const moved = host.querySelector("article:last-child li:last-child");
  const patches = view.diff(prev, next);
  expect(patches.every((p) => p.at)).toBe(true);
  dom.update(host, patches);
  expect(host.innerHTML).toBe(fresh(view, next));
  expect(host.querySelector("li")).toBe(moved);
  expect(moved!.textContent).toBe("edited");
});

test.each([
  "    li {row.name}",
  "    if row.visible\n      b {row.name}\n    i {row.name}",
  "    div {row.name}\n    span {row.id}",
])("mixed keyed edits match a fresh render for %s", (body) => {
  const view = compileToView(
    "main\n  em header\n  for row in rows key row.id\n" +
      body +
      "\n  strong {title}",
  );
  const dom = new DomPlugin();
  const host = document.createElement("main");
  let prev = { rows: [a, b, c], title: "start" };
  dom.mount(host, view, {
    state: prev,
  });
  let seed = 123;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let step = 0; step < 100; step++) {
    const rows = Array.from({ length: 8 }, (_, id) =>
      item(id, step + "-" + id, rand() < 0.5),
    ).filter(() => rand() < 0.7);
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    const next = { rows, title: String(step) };
    const patches = view.diff(prev, next);
    expect(patches.every((p) => p.at)).toBe(true);
    dom.update(host, patches);
    expect(host.innerHTML).toBe(fresh(view, next));
    prev = next;
  }
});

test("consecutive diffs resolve moves against each intermediate order", () => {
  const view = compileToView(
    "ul\n  for row in rows key row.id\n    li {row.name}",
  );
  const start = { rows: [] };
  const full = { rows: [a, b, c] };
  const next = { rows: [c, a, b] };
  const host = document.createElement("main");
  const dom = new DomPlugin();
  dom.mount(host, view, {
    state: start,
  });
  dom.update(host, [...view.diff(start, full), ...view.diff(full, next)]);
  expect(host.innerHTML).toBe(fresh(view, next));
});
