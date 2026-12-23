import type { Message } from "@pavlus/client";
import { validateOps } from "@pavlus/client/plugins/canvas";
import { describe, expect, it } from "vitest";
import {
  applyAll,
  inLayer,
  type Move,
  parseMove,
  solved,
} from "../app/cube.ts";
import {
  HOLD_MS,
  type HelpState,
  help,
  initialState,
} from "../app/help/help.ts";
import {
  CIRCLES,
  type Choice,
  dotAt,
  longest,
  MOVES,
  pictureOf,
  STEPS,
  slantest,
  VIEWS,
} from "../app/help/steps.ts";
import { along, crossingOf, dotsOf, pathOf, slotOf } from "../app/scene.ts";

const choice = (by: Partial<Choice> = {}): Choice => ({
  ringA: 1,
  ringB: 1,
  move: "U",
  dot: longest(solved(), by.move ?? "U"),
  view: "all",
  stickers: solved(),
  ...by,
});

describe("the steps of the help page", () => {
  it("every step draws something the canvas accepts, all the way through, for every choice", () => {
    STEPS.forEach((step, i) => {
      for (const { name } of MOVES.filter(
        (m) => step.pick !== "face" || !"My".includes(m.name),
      ))
        for (const p of [0, 0.01, 0.25, 0.5, 0.77, 0.999, 1])
          for (const ring of [0, 1, 2]) {
            const { ops, lines } = pictureOf(
              i,
              p,
              choice({
                move: name,
                ringA: ring,
                ringB: 2 - ring,
                view: VIEWS[ring].name,
                ...(step.pick === "face"
                  ? { dot: slantest(solved(), name) }
                  : {}),
              }),
            );
            expect(validateOps(ops), `${step.title} ${name} ${p}`).toBeNull();
            expect(lines.join()).not.toMatch(/NaN|undefined|Infinity/);
          }
    });
  });

  it("the crossings of step 3 are on both circles, whatever the radii", () => {
    for (const a of CIRCLES[1])
      for (const b of CIRCLES[2]) {
        const { h, l, points } = crossingOf(a, b);
        expect(h).toBeGreaterThan(0);
        expect(l * l + h * h).toBeCloseTo(a.r * a.r, 6);
        for (const q of points)
          for (const c of [a, b])
            expect(Math.hypot(q.x - c.x, q.y - c.y)).toBeCloseTo(c.r, 6);
      }
  });

  it("the path of step 7 is the way the cube's own dots go", () => {
    for (const { name } of MOVES) {
      const move = parseMove(name) as Move;
      for (const t of [0, 0.3, 1]) {
        const dots = dotsOf(solved(), { move, t }, CIRCLES);
        solved().forEach((s, i) => {
          if (!inLayer(s, move)) return;
          const q = along(pathOf(CIRCLES, move, s), t);
          expect(q.x).toBeCloseTo(dots[i].x, 9);
          expect(q.y).toBeCloseTo(dots[i].y, 9);
        });
      }
    }
  });

  it("step 6 counts what moves: 21 for a face, 12 for a slice, all 54 for the cube", () => {
    const total = (move: string) =>
      pictureOf(5, 0, choice({ move })).lines.at(-1);
    expect(total("U")).toContain("21");
    expect(total("M")).toContain("12");
    expect(total("y")).toContain("54");
  });

  it("a tap finds a dot that moves, and nothing far from one", () => {
    const c = choice();
    const s = c.stickers[c.dot];
    const q = slotOf(CIRCLES, s.p, s.n);
    expect(dotAt(6, c, q.x + 5, q.y - 5)).toBe(c.dot);
    expect(dotAt(6, c, 2, 2)).toBeNull();
  });
});

describe("the help page", () => {
  const page = () => {
    const h = {
      s: initialState(),
      send(id: string, msg: Partial<Message> = {}) {
        const fx = (
          help as unknown as Record<string, (m: Message, s: HelpState) => any[]>
        )[id]({ id, ...msg }, h.s);
        for (const e of fx)
          if (e.plugin === "store") h.s = { ...h.s, ...e.value };
        return fx;
      },
      play(ms: number) {
        for (let t = 0; t < ms; t += 20)
          h.send("tick", { payload: { dt: 20 } });
      },
    };
    return h;
  };

  it("goes through the steps and back, each from its beginning", () => {
    const h = page();
    expect(h.s).toMatchObject({
      counter: `1 / ${STEPS.length}`,
      isFirst: true,
    });
    h.send("back");
    expect(h.s.step).toBe(0);
    for (let i = 1; i < STEPS.length; i++) {
      h.play(500);
      h.send("next");
      expect(h.s).toMatchObject({ step: i, ms: 0, title: STEPS[i].title });
    }
    expect(h.s.isLast).toBe(true);
    h.send("next");
    expect(h.s.step).toBe(STEPS.length - 1);
    h.send("back");
    expect(h.s.step).toBe(STEPS.length - 2);
  });

  it("a step plays to its end and stops; the slider puts it anywhere; play starts it over", () => {
    const h = page();
    h.play(STEPS[0].ms + 100);
    expect(h.s).toMatchObject({
      playing: false,
      slider: 1000,
      playLabel: "Ещё раз",
    });
    expect(h.send("tick", { payload: { dt: 20 } })).toEqual([]);
    h.send("seek", { event: { type: "input", value: "250" } as any });
    expect(h.s).toMatchObject({ slider: 250, playing: false });
    h.send("play");
    expect(h.s).toMatchObject({ slider: 250, playing: true });
    h.play(STEPS[0].ms);
    h.send("play");
    expect(h.s).toMatchObject({ slider: 0, playing: true });
  });

  it("the last step goes on turning the cube", () => {
    const h = page();
    for (let i = 1; i < STEPS.length; i++) h.send("next");
    h.play(2 * (STEPS[STEPS.length - 1].ms + HOLD_MS) + 100);
    expect(h.s.stickers).toEqual(applyAll(solved(), ["U", "U"]));
    h.send("move", { payload: "R" });
    expect(h.s.stickers).toEqual(applyAll(solved(), ["U", "U"]));
    expect(h.s.moves.filter((m) => m.isOn)).toMatchObject([{ name: "R" }]);
    h.send("back");
    expect(h.s.stickers).toEqual(solved());
  });

  it("a tap chooses the dot only on the steps that follow one", () => {
    const h = page();
    const other = solved().findIndex(
      (s, i) => inLayer(s, parseMove("U") as Move) && i !== h.s.dot,
    );
    const s = solved()[other];
    const at = { type: "pointerdown", ...slotOf(CIRCLES, s.p, s.n) };
    expect(h.send("touch", { payload: at })).toEqual([]);
    for (let i = 0; i < 6; i++) h.send("next");
    h.send("touch", { payload: at });
    expect(h.s.dot).toBe(other);
  });

  it("the steps about the face follow a dot whose distance changes, of a move that has a face", () => {
    const h = page();
    const first = STEPS.findIndex((s) => s.pick === "face");
    for (let i = 0; i < first - 1; i++) h.send("next");
    h.send("move", { payload: "M" });
    h.send("next");
    expect(h.s).toMatchObject({ step: first, move: "U" });
    expect(h.s.moves.map((m) => m.name)).toEqual(["U", "R", "F", "D"]);
    for (const { name } of h.s.moves) {
      h.send("move", { payload: name });
      const m = parseMove(name) as Move;
      const s = h.s.stickers[h.s.dot];
      expect(Math.abs(s.n[m.axis])).toBe(1);
      const { r0, r1, da } = pathOf(CIRCLES, m, s);
      expect(Math.abs(r1 - r0)).toBeGreaterThan(1);
      expect(Math.abs(da)).toBeGreaterThan(0.1);
    }
  });

  it("the switch chooses the dots; a slice has no face to show", () => {
    const h = page();
    const at = STEPS.findIndex((s) => s.view === "face");
    for (let i = 0; i < at; i++) h.send("next");
    expect(h.s).toMatchObject({ hasViews: true, view: "face" });
    for (const v of ["all", "moving", "face"]) {
      h.send("show", { payload: v });
      expect(h.s.views.filter((b) => b.isOn)).toMatchObject([{ name: v }]);
    }
    h.send("move", { payload: "M" });
    expect(h.s.view).toBe("moving");
    expect(h.send("show", { payload: "face" })).toEqual([]);
  });
});
