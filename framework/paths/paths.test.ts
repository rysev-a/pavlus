import { expect, test } from "vitest";
import { getIn, mergeAt, removeAt, segments, setAt } from "./mod.ts";

test("string and array paths address the same nested fields", () => {
  const state = setAt({}, segments("rows.0.name"), undefined);
  expect(state).toEqual({ rows: [{ name: undefined }] });
  expect(getIn(state, ["rows", 0, "name"]).exists).toBe(true);
  expect(getIn(state, "rows.0.missing").exists).toBe(false);
  expect(getIn(state, "").value).toBe(state);
});

test("writes copy only the affected branches and preserve input snapshots", () => {
  const first = { id: 1, title: "First" };
  const state = { rows: [first, { id: 2, title: "Second" }] };
  const next = mergeAt(state, ["rows", 1], { title: "Changed" });
  expect(getIn(next, "rows.0").value).toBe(first);
  expect(getIn(next, "rows.1").value).toEqual({ id: 2, title: "Changed" });
  expect(state.rows[1].title).toBe("Second");
  expect(removeAt(next, ["rows", 1])).toEqual({ rows: [first] });
  expect(removeAt(next, ["rows", 5])).toBe(next);
  expect(setAt(next, ["rows", 0], first)).toBe(next);
});
