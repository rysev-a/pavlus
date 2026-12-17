// The address and the plot agree: an exercise's row moves the URL to the
// exercise's own address ("/sorting/bubble-sort"), a reload there puts the
// exercise back on the plot, the back button leaves it for the plain one.

import type { Effect, Message } from "@pavlus/client";
import { describe, expect, test } from "vitest";
import { Editor, type EdState, initialState } from "../modules/plot/editor.ts";
import { EXERCISES } from "../modules/plot/exercises.ts";
import { exOfPath, exPathOf } from "../pages/routes.ts";

const mergedOf = (effects: Effect[]): EdState =>
  (effects[0] as unknown as { value: Record<string, unknown> })
    .value as unknown as EdState;

const at = (path: string): Message =>
  ({
    id: "route.changed",
    payload: { path, search: "", hash: "" },
  }) as Message;

const hasNav = (effects: Effect[]): boolean =>
  effects.some((e) => (e as { plugin?: string }).plugin === "router");

describe("the address of an exercise", () => {
  test("every exercise reads to its own address, and back", () => {
    for (const ex of EXERCISES) {
      const path = exPathOf(ex.id);
      expect(path.startsWith("/")).toBe(true);
      expect(exOfPath(path)).toBe(ex.id);
    }
  });

  test("the bubble sort answers to its short name too", () => {
    expect(exPathOf("a06")).toBe("/sorting/bubble-sort");
    expect(exOfPath("/sorting/bubble-sort")).toBe("a06");
    expect(exOfPath("/sorting/bubble")).toBe("a06");
  });

  test("no address, a strange section or a strange title name nothing", () => {
    expect(exOfPath("/")).toBeUndefined();
    expect(exOfPath("/sorting")).toBeUndefined();
    expect(exOfPath("/sorting/nope")).toBeUndefined();
    expect(exOfPath("/no-such/bubble-sort")).toBeUndefined();
    expect(exOfPath("/sorting/bubble-sort/extra")).toBeUndefined();
  });
});

describe("starting and leaving an exercise", () => {
  test("a row clicked moves the address to the exercise", () => {
    const ed = new Editor();
    const effects = ed.startEx(
      { id: "startEx", payload: "a06" } as Message,
      initialState(),
    );
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("a06");
    expect(s1.route).toBe("/sorting/bubble-sort");
    expect(effects.at(-1)).toEqual({
      plugin: "router",
      type: "navigate",
      url: "/sorting/bubble-sort",
    });
  });

  test("the exercise the address already tells of asks for no history entry", () => {
    const ed = new Editor();
    const s0 = { ...initialState(), route: "/sorting/bubble-sort" };
    const effects = ed.startEx(
      { id: "startEx", payload: "a06" } as Message,
      s0,
    );
    expect(hasNav(effects)).toBe(false);
    expect(mergedOf(effects).exId).toBe("a06");
  });

  test("the walkthrough sits at the exercise's address too", () => {
    const ed = new Editor();
    const effects = ed.solveEx(
      { id: "solveEx", payload: "a06" } as Message,
      initialState(),
    );
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("a06");
    expect(s1.route).toBe("/sorting/bubble-sort");
    expect(effects.at(-1)).toEqual({
      plugin: "router",
      type: "navigate",
      url: "/sorting/bubble-sort",
    });
  });

  test("leaving moves the address back to the plain plot", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.startEx({ id: "startEx", payload: "a06" } as Message, initialState()),
    );
    const effects = ed.stopEx({ id: "stopEx" } as Message, s0);
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("");
    expect(s1.route).toBe("/");
    expect(effects.at(-1)).toEqual({
      plugin: "router",
      type: "navigate",
      url: "/",
    });
  });

  test("clearing the plot of an exercise leaves it, address and all", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.startEx({ id: "startEx", payload: "a06" } as Message, initialState()),
    );
    const effects = ed.clearAll({ id: "clearAll" } as Message, s0);
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("");
    expect(s1.route).toBe("/");
    expect(s1.nodes.length).toBe(0);
    expect(effects.at(-1)).toEqual({
      plugin: "router",
      type: "navigate",
      url: "/",
    });
  });

  test("clearing a plain plot stays plain", () => {
    const ed = new Editor();
    const effects = ed.clearAll({ id: "clearAll" } as Message, initialState());
    expect(hasNav(effects)).toBe(false);
    expect(mergedOf(effects).route).toBe("/");
  });
});

describe("the address tells the plot where to start", () => {
  test("an exercise's address puts it back on the plot", () => {
    const ed = new Editor();
    const effects = ed["route.changed"](at("/sorting/bubble"), initialState());
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("a06");
    expect(s1.route).toBe("/sorting/bubble");
    expect(s1.nodes.length).toBeGreaterThan(0);
    // the address is already there: no history entry is written
    expect(hasNav(effects)).toBe(false);
  });

  test("the route the state holds asks for nothing", () => {
    const ed = new Editor();
    const s0 = { ...initialState(), route: "/sorting/bubble-sort" };
    expect(ed["route.changed"](at("/sorting/bubble-sort"), s0)).toEqual([]);
  });

  test("the plain address leaves the exercise", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.startEx({ id: "startEx", payload: "a06" } as Message, initialState()),
    );
    const effects = ed["route.changed"](at("/"), s0);
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("");
    expect(s1.route).toBe("/");
    expect(hasNav(effects)).toBe(false);
  });

  test("a strange address stops the exercise and holds the route", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.startEx({ id: "startEx", payload: "a06" } as Message, initialState()),
    );
    const effects = ed["route.changed"](at("/no/such"), s0);
    const s1 = mergedOf(effects);
    expect(s1.exId).toBe("");
    expect(s1.route).toBe("/no/such");
    expect(hasNav(effects)).toBe(false);
  });

  test("the saved graph does not push the exercise off the plot", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed["route.changed"](at("/sorting/bubble-sort"), initialState()),
    );
    const s1 = mergedOf(
      ed.loaded({ id: "loaded", payload: { text: null } } as Message, s0),
    );
    expect(s1.ready).toBe(true);
    expect(s1.exId).toBe("a06");
    expect(s1.nodes.length).toBeGreaterThan(0);
  });
});
