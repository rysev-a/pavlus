import { expect, test } from "vitest";
import { checkIn } from "./check-in.js";

const state = Object.freeze({ openShow: "Saturday", count: null });

test("a reply for a different show cannot change the store or the screen", () => {
  const message = { id: "loaded", payload: { show: "Friday", count: 4 } };
  expect(checkIn(message, state)).toEqual([]);
});

test("the open show's count goes to both plugins, including zero", () => {
  const message = { id: "loaded", payload: { show: "Saturday", count: 0 } };
  expect(checkIn(message, state)).toEqual([
    { plugin: "store", type: "set", value: { openShow: "Saturday", count: 0 } },
    { plugin: "screen", type: "show", value: 0 },
  ]);
});

test("the counter ignores other messages before reading their payload", () => {
  expect(checkIn({ id: "mounted" }, state)).toEqual([]);
});
