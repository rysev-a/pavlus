import { describe, expect, test } from "vitest";
import {
  asView,
  diffKeyedList,
  joinClasses,
  type KeyedListOps,
  sameValues,
  setAttr,
  toAttr,
  toText,
} from "./helpers.ts";

describe("value helpers", () => {
  test("toText: nothing for null, undefined and false", () => {
    expect([null, undefined, false, 0, "", "a", true, 5].map(toText)).toEqual([
      "",
      "",
      "",
      "0",
      "",
      "a",
      "true",
      "5",
    ]);
  });

  test("toAttr: null removes, true is empty, the rest is a string", () => {
    expect([null, undefined, false, true, 0, "x"].map(toAttr)).toEqual([
      null,
      null,
      null,
      "",
      "0",
      "x",
    ]);
  });

  test("joinClasses skips empty names and gives null for none", () => {
    expect(joinClasses(["a", "", null, false, "b"])).toBe("a b");
    expect(joinClasses(["", null])).toBeNull();
  });

  test("setAttr leaves absent attributes out", () => {
    const attrs: Record<string, string> = {};
    setAttr(attrs, "a", "1");
    setAttr(attrs, "b", null);
    expect(attrs).toEqual({ a: "1" });
  });

  test("sameValues: identical, or arrays with identical elements", () => {
    const o = {};
    expect(sameValues(o, o)).toBe(true);
    expect(sameValues([o, 1], [o, 1])).toBe(true);
    expect(sameValues([o], [{}])).toBe(false);
    expect(sameValues([1], [1, 2])).toBe(false);
    expect(sameValues({}, {})).toBe(false);
  });

  test("asView: a view, a component with a view, nothing, or an error", () => {
    const view = { render: () => [], diff: () => [] };
    expect(asView(view)).toBe(view);
    expect(asView({ view })).toBe(view);
    expect(asView(null)).toBeNull();
    expect(asView(undefined)).toBeNull();
    expect(() => asView({ nope: 1 })).toThrow(/needs a view/);
  });
});

describe("diffKeyedList", () => {
  /** Records the operations as readable strings. */
  function run(prev: string[], next: string[]): string[] {
    const log: string[] = [];
    const ops: KeyedListOps = {
      remove: (key) => log.push(`remove ${key}`),
      insert: (index, before) =>
        log.push(`insert ${next[index]} before ${before}`),
      move: (key, before) => log.push(`move ${key} before ${before}`),
      common: (p, n) => log.push(`common ${prev[p]}->${n}`),
    };
    diffKeyedList(prev, next, (key) => `start:${key}`, "end", ops);
    return log;
  }

  test("removes first, then inserts from the end, then common items", () => {
    expect(run(["a", "b", "c"], ["a", "c", "d"])).toEqual([
      "remove b",
      "insert d before end",
      "common a->0",
      "common c->1",
    ]);
  });

  test("a rotation costs one move in either direction", () => {
    const keys = Array.from({ length: 1000 }, (_, i) => String(i));
    const rotated = ["999", ...keys.slice(0, -1)];
    expect(run(keys, rotated).filter((s) => !s.startsWith("common"))).toEqual([
      "move 999 before start:0",
    ]);
    expect(run(rotated, keys).filter((s) => !s.startsWith("common"))).toEqual([
      "move 999 before end",
    ]);
  });

  test("every partial permutation reaches its target with the fewest range moves", () => {
    const prev = ["a", "b", "c", "d", "e"];
    function check(next: string[], rest: string[]) {
      const dom = [...prev];
      const common: string[] = [];
      let moves = 0;
      const place = (key: string, before: string) => {
        const slot = before === "end" ? dom.length : dom.indexOf(before);
        if (slot < 0) throw new Error("Missing anchor " + before);
        dom.splice(slot, 0, key);
      };
      diffKeyedList(prev, next, (k) => k, "end", {
        remove(k) {
          dom.splice(dom.indexOf(k), 1);
        },
        insert(i, before) {
          place(next[i], before);
        },
        move(k, before) {
          moves++;
          dom.splice(dom.indexOf(k), 1);
          place(k, before);
        },
        common(i, j) {
          common.push(prev[i]);
          expect(prev[i]).toBe(next[j]);
        },
      });
      expect(dom).toEqual(next);
      expect(common).toEqual(next.filter((k) => prev.includes(k)));
      // Independent oracle: longest common subsequence by dynamic programming.
      let lengths = Array(next.length + 1).fill(0);
      for (const key of prev) {
        const row = [0];
        next.forEach((value, i) =>
          row.push(
            value === key ? lengths[i] + 1 : Math.max(lengths[i + 1], row[i]),
          ),
        );
        lengths = row;
      }
      expect(moves).toBe(common.length - lengths[next.length]);
      for (const k of rest)
        check(
          [...next, k],
          rest.filter((x) => x !== k),
        );
    }
    check([], [...prev, "new"]);
  });

  test("an unchanged list only reports common items", () => {
    expect(run(["a", "b"], ["a", "b"])).toEqual(["common a->0", "common b->1"]);
  });

  test("duplicate keys are an error that names the key", () => {
    expect(() => run(["a", "a"], [])).toThrow(/duplicate key a/);
    expect(() => run([], ["b", "b"])).toThrow(/duplicate key b/);
  });
});
