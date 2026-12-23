import { compileToView } from "@pavlus/client/compiler";
import { expect, test } from "vitest";
import { runList, type Scenario, template } from "../app/list.ts";

const compiled = compileToView(template);
test("a new array with 999 shared rows needs one move and one text change", () => {
  const { prev, next, patches, stats, moves } = runList(1000, "both", false);
  expect(stats).toEqual({
    keys: 2000,
    matched: 1000,
    shared: 999,
    compared: 1,
  });
  expect(moves).toEqual(new Set([1000]));
  expect(next.rows[0]).toBe(prev.rows[999]);
  expect(next.rows[2]).not.toBe(prev.rows[1]);
  expect(patches).toEqual(compiled.diff(prev, next));
  expect(patches.map((p) => p.op)).toEqual(["move", "text"]);
  expect(patches[1]).toMatchObject({ text: "Mira" });
});
test("copying every object increases comparisons without changing the patches", () => {
  const copied = runList(10000, "both", true);
  const shared = runList(10000, "both", false);
  expect(copied.stats.compared).toBe(10000);
  expect(shared.stats.compared).toBe(1);
  expect(shared.patches).toEqual(copied.patches);
});
test("reuse the array to skip the entire loop", () => {
  const { stats, patches } = runList(1000, "unchanged", false);
  expect(stats).toEqual({ keys: 0, matched: 0, shared: 0, compared: 0 });
  expect(patches).toEqual([]);
});
const cases: [Scenario, string[]][] = [
  ["sameRow", ["move", "text"]],
  ["move", ["move"]],
  ["edit", ["text"]],
  ["remove", ["remove"]],
  ["insert", ["insert"]],
  ["unchanged", []],
];
test.each(cases)("%s agrees with the uninstrumented compiler", (name, ops) => {
  for (const copy of [true, false]) {
    const { prev, next, patches } = runList(6, name, copy);
    expect(patches).toEqual(compiled.diff(prev, next));
    expect(patches.map((p) => p.op)).toEqual(ops);
  }
});
test("a template that displays indices must update shifted labels even for shared rows", () => {
  const numbered = compileToView(
    "ul\n  for row, i in rows key row.id\n    li {i} {row.name}",
  );
  const { prev, next } = runList(6, "move", false);
  const operations = numbered.diff(prev, next).map((p) => p.op);
  expect(operations).toEqual(["move", ...Array(6).fill("text")]);
});
