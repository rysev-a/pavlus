import { describe, expect, test } from "vitest";
import { flowDemo, renderStep } from "../modules/plot/demo.ts";
import { EXERCISES } from "../modules/plot/exercises.ts";

describe("the demo renderer", () => {
  test("draws no NaN anywhere and a sane box", () => {
    const steps = renderStep({
      say: "a row, a pointer, a word",
      cells: [{ s: "1" }, { s: "2", m: "hot" }],
      ptrs: [{ at: 1, label: "i" }],
      aux: [{ s: "3" }],
      auxKey: "out",
      vars: [{ k: "sum", v: "3" }],
    });
    for (const r of steps.rects)
      for (const v of [r.x, r.y, r.w, r.h])
        expect(v.includes("NaN")).toBe(false);
    expect(steps.box).toMatch(/^0 0 [\d.]+ [\d.]+$/);
    expect(Number(steps.box.split(" ")[2])).toBeGreaterThan(100);
    expect(Number(steps.box.split(" ")[3])).toBeGreaterThan(20);
  });

  test("a solution graph walks node by node", () => {
    const nodes = [
      { id: "a", kind: "num" as const, x: 40, y: 40, value: 2 },
      { id: "b", kind: "num" as const, x: 40, y: 120, value: 3 },
      { id: "m", kind: "add" as const, x: 320, y: 40 },
      { id: "o", kind: "out" as const, x: 640, y: 40 },
    ];
    const edges = [
      { id: "e1", from: "a", to: "m", slot: 0 as const },
      { id: "e2", from: "b", to: "m", slot: 1 as const },
      { id: "e3", from: "m", to: "o", slot: 0 as const },
    ];
    const demo = flowDemo(nodes, edges);
    expect(demo.steps.length).toBeGreaterThanOrEqual(3);
    for (const st of demo.steps) expect(st.say.trim()).not.toBe("");
  });
});

describe("every exercise carries a playable demo", () => {
  test("each has three steps or more, every one with something to say", () => {
    for (const ex of EXERCISES) {
      expect(ex.demo, `${ex.id} has no demo`).toBeDefined();
      expect(
        ex.demo.steps.length,
        `${ex.id} is too short`,
      ).toBeGreaterThanOrEqual(3);
      for (const [i, st] of ex.demo.steps.entries())
        expect(st.say.trim(), `${ex.id} step ${i} says nothing`).not.toBe("");
    }
  });

  test("every step of every demo draws without NaN and without growing wild", () => {
    for (const ex of EXERCISES) {
      expect(
        ex.demo.steps.length,
        `${ex.id} runs too long`,
      ).toBeLessThanOrEqual(60);
      for (const [i, st] of ex.demo.steps.entries()) {
        const sh = renderStep(st);
        expect(sh.box.includes("NaN"), `${ex.id} step ${i} draws NaN`).toBe(
          false,
        );
        const w = Number(sh.box.split(" ")[2]);
        expect(w, `${ex.id} step ${i} is too wide: ${w}`).toBeLessThanOrEqual(
          1400,
        );
      }
    }
  });
});
