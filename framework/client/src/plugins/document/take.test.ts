// The embed util: taking a parent's message apart into the prefix and the
// page's own message again. The document plugin's `prefix` effect answers
// with what it computes.

import { describe, expect, test } from "vitest";
import type { Message } from "../../core/types.ts";
import { takeMessage } from "./take.ts";

describe("takeMessage", () => {
  test("a message of the parent carries the name at the end: the prefix is before it", () => {
    const msg: Message = { id: "route.vb.gotPrefix", payload: 1 };
    expect(takeMessage(msg, "gotPrefix")).toEqual({
      prefix: "route.vb.",
      message: { id: "gotPrefix", payload: 1 },
    });
  });

  test("at the top of the app the prefix is empty", () => {
    expect(takeMessage({ id: "gotPrefix" }, "gotPrefix")).toEqual({
      prefix: "",
      message: { id: "gotPrefix" },
    });
  });

  test("the message keeps everything but the id: payload, ctx, event", () => {
    const msg: Message = {
      id: "fs.pick",
      payload: { id: 7 },
      ctx: { req: 1 },
    };
    expect(takeMessage(msg, "pick")?.message).toEqual({
      id: "pick",
      payload: { id: 7 },
      ctx: { req: 1 },
    });
  });

  test("the original message is left alone", () => {
    const msg: Message = { id: "fs.gotPrefix" };
    takeMessage(msg, "gotPrefix");
    expect(msg).toEqual({ id: "fs.gotPrefix" });
  });

  test("a name that is only part of the id is not an address: undefined", () => {
    expect(takeMessage({ id: "pickling" }, "pick")).toBeUndefined();
    expect(takeMessage({ id: "pick" }, "gotPrefix")).toBeUndefined();
  });

  test("any prefix counts: the caller says whether it is theirs", () => {
    // `other.` may be a sibling page the message just passes through —
    // taking the address apart is the same job whoever lives under it
    expect(takeMessage({ id: "other.pick" }, "pick")).toEqual({
      prefix: "other.",
      message: { id: "pick" },
    });
  });
});
