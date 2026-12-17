import { expect, test } from "vitest";
import { type ComponentFn, namespace } from "./mod.ts";

test("absent keyed children cannot receive late replies even with shared props", () => {
  const child = namespace(
    "row",
    () => [{ plugin: "log", type: "unexpected" }],
    {
      each: "items",
      props: () => ({ theme: "dark" }),
    },
  );
  const state = { items: { a: {} } };
  for (const id of [
    "row.gone.saved",
    "row.constructor.saved",
    "row.a.",
    "row.a",
  ]) {
    expect(child({ id }, state)).toEqual([]);
  }
  expect(child({ id: "row.a.saved" }, state)).toHaveLength(1);
});

test("capture and bubbling preserve local values and isolate sibling addresses", () => {
  const request = Object.freeze({
    plugin: "http",
    type: "request",
    id: "save",
    url: "/save",
    onSuccess: "saved",
    onError: "failed",
  });
  const leaf: ComponentFn<{ n: number }> = (msg, state) => {
    expect(msg).toEqual({ id: "save", payload: 1 });
    return [
      request,
      { plugin: "store", type: "set", path: ["n"], value: state.n + 1 },
      { plugin: "store", type: "set", path: "", value: state },
    ];
  };
  const board = namespace("row", leaf, { each: "items" });
  const app = namespace("board", board, { key: "data" });
  const state = { data: { items: { a: { n: 1 }, b: { n: 4 } } } };
  for (const key of ["a", "b"] as const) {
    const path = "board.row." + key;
    const msg = Object.freeze({ id: path + ".save", payload: 1 });
    const result = app(msg, state);
    expect(result[0]).toEqual({
      ...request,
      onSuccess: path + ".saved",
      onError: path + ".failed",
    });
    expect(result[1]).toMatchObject({
      path: ["data", "items", key, "n"],
      value: state.data.items[key].n + 1,
    });
    expect(result[2].path).toBe("data.items." + key);
  }
});
