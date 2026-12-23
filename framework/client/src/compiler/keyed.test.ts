// @vitest-environment jsdom
import { expect, test } from "vitest";
import { mountView } from "../testing/mod.ts";
import { compileToView } from "./mod.ts";

const view = compileToView(`ul
  for row in rows key row.id
    li {row.name}`);

test("render and diff report both positions of a duplicate normalized key", () => {
  const valid = { rows: [{ id: 7 }, { id: 8 }] };
  const invalid = { rows: [{ id: 7 }, { id: 8 }, { id: "7" }] };
  const message = /duplicate key 7 at line 2 \(positions 1 and 3\)/;
  expect(() => view.render(invalid)).toThrow(message);
  expect(() => view.diff(valid, invalid)).toThrow(message);
  expect(() => view.diff(invalid, valid)).toThrow(message);
  expect(() => view.diff(invalid, { rows: [...invalid.rows] })).toThrow(
    message,
  );
});

test("nested and sibling loops can reuse keys in their own lists", () => {
  const nested = compileToView(`for group in groups key group.id
  ul
    for row in group.rows key row.id
      li {row.name}
    for row in group.rows key row.id
      li {row.name}`);
  const rows = [{ id: 1, name: "One" }];
  const groups = [
    { id: 1, rows },
    { id: 2, rows },
  ];
  expect(() => nested.render({ groups })).not.toThrow();
  expect(() =>
    nested.render({ groups: [...groups, { id: 3, rows: [...rows, ...rows] }] }),
  ).toThrow(/duplicate key 1 at line 3 \(positions 1 and 2\)/);
});

test("equal keys still check outer bindings, reordered keys update indices in place", () => {
  const indexed = compileToView(`ul
  for row, i in rows key row.id
    li {prefix} {i} {row.name}`);
  const rows = [
    { id: 1, name: "One" },
    { id: 2, name: "Two" },
  ];
  const dom = mountView(indexed, { prefix: "A", rows });
  const first = dom.root.querySelector("li");
  dom.set({ prefix: "B", rows: [...rows] });
  expect(first?.textContent).toBe("B 0 One");
  dom.set({ prefix: "B", rows: [...rows].reverse() });
  expect(dom.root.querySelector("li:last-child")).toBe(first);
  expect(first?.textContent).toBe("B 1 One");
  dom.unmount();
});

test("an edit among 1,000 shared rows compares only the changed names, even with a move", () => {
  let reads = 0;
  function row(id: number, name: string) {
    return {
      id,
      get name() {
        reads++;
        return name;
      },
    };
  }
  const rows = Array.from({ length: 1000 }, (_, id) => row(id, String(id)));
  const edited = [...rows];
  edited[1] = row(1, "Edited");
  expect(view.diff({ rows }, { rows: edited }).map((p) => p.op)).toEqual([
    "text",
  ]);
  expect(reads).toBe(2);
  reads = 0;
  edited.unshift(edited.pop()!);
  expect(view.diff({ rows }, { rows: edited }).map((p) => p.op)).toEqual([
    "move",
    "text",
  ]);
  expect(reads).toBe(2);
});
