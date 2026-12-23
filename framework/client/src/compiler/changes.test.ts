import { createApp } from "../core/mod.ts";
import { expect, test } from "vitest";
import {
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { compileToView } from "./mod.ts";

const view = compileToView(`ul
  for row in rows key row.id
    li(class:on=row.on @click=pick(row.name)) {row.name}`);
const rows = Array.from({ length: 5 }, (_, id) => ({
  id,
  name: String(id),
  on: false,
}));
const prev = { rows };
const replace = (
  list: typeof rows,
  index: number,
  row: (typeof rows)[number],
) => list.map((r, i) => (i === index ? row : r));
const edited = { rows: replace(rows, 3, { id: 3, name: "new", on: true }) };

test("targeted edits reuse binding code in document order and deduplicate rows", () => {
  const next = {
    rows: replace(edited.rows, 1, { id: 1, name: "also", on: true }),
  };
  const patches = view.diff(prev, next, [
    { type: "merge", path: "rows.3" },
    { type: "set", path: ["rows", 1, "name"] },
    { type: "set", path: "rows.3.on" },
  ]);
  expect(patches).toEqual(view.diff(prev, next));
  expect(patches.length).toBeGreaterThan(2);
});

test("store paint hints read only the edited row's keys", () => {
  let reads = 0;
  const source = {
    rows: Array.from({ length: 1000 }, (_, i) => ({
      get id() {
        reads++;
        return i;
      },
      name: "old",
    })),
  };
  let count = 0;
  const app = createApp({
    plugins: { store: createStorePlugin(source) },
    app: ({ id, payload }) => {
      if (id === "edit")
        return [
          store.set(["rows", 500, "name"], "new", { onSuccess: "paint" }),
        ];
      if (id === "paint") {
        const { prev, next, changes } = payload as any;
        expect(changes).toEqual([{ type: "set", path: ["rows", 500, "name"] }]);
        reads = 0;
        const targeted = view.diff(prev, next, changes);
        count = reads;
        expect(targeted).toEqual(view.diff(prev, next));
        expect(targeted.length).toBeGreaterThan(0);
      }
      return [];
    },
  });
  app.dispatch({ id: "edit" });
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(2);
});

test("structural changes and invalid or broad hints use full reconciliation", () => {
  for (const [next, path] of [
    [edited, "rows"],
    [edited, "rows.03"],
    [edited, "other.3"],
    [edited, "rows.8"],
    [{ rows: rows.slice(1) }, "rows.0"],
    [{ rows: rows.slice().reverse() }, "rows.0"],
    [{ rows: replace(rows, 3, { ...rows[3], id: 42 }) }, "rows.3.id"],
  ] as const)
    expect(view.diff(prev, next, [{ type: "set", path }])).toEqual(
      view.diff(prev, next),
    );
  expect(view.diff(prev, edited, [])).toEqual(view.diff(prev, edited));
  expect(view.diff(prev, edited, [{ type: "update", path: "" }])).toEqual(
    view.diff(prev, edited),
  );
});

test("bindings reading other rows still update every dependent node", () => {
  const list = compileToView("for row in rows key row.id\n  li {rows[3].name}");
  expect(
    list.diff(prev, edited, [{ type: "set", path: "rows.3.name" }]),
  ).toEqual(list.diff(prev, edited));
});

test("ordinary templates accept changes and retain legacy embed suffixes", () => {
  const text = compileToView("p {name}");
  const a = { name: "a" },
    b = { name: "b" };
  expect(text.diff(a, b, [{ type: "set", path: "name" }])).toEqual(
    text.diff(a, b),
  );
  expect(text.diff(a, b, "child/")).toMatchObject([{ id: "child/1" }]);
});

test("a nested keyed list still reconciles moves and edits within a touched row", () => {
  const nested = compileToView(`for group in groups key group.id
  for item in group.items key item.id
    p {item.name}`);
  const a = { groups: [{ id: 7, items: rows }] };
  const b = { groups: [{ id: 7, items: edited.rows.slice().reverse() }] };
  const expected = nested.diff(a, b);
  expect(expected.some((p) => p.op === "move")).toBe(true);
  expect(nested.diff(a, b, [{ type: "set", path: "groups.0.items" }])).toEqual(
    expected,
  );
});

test("reported key collisions still fail validation", () => {
  const duplicate = { rows: replace(rows, 3, rows[0]) };
  expect(() =>
    view.diff(prev, duplicate, [{ type: "set", path: "rows.3.id" }]),
  ).toThrow(/duplicate/i);
});
