// @vitest-environment jsdom

import type { Effect, Message } from "@pavlus/client";
import type { SvgNode } from "@pavlus/client/plugins/svg";
import { mountView } from "@pavlus/client/testing";
import { describe, expect, test } from "vitest";
import { type GNode, nodeW, type Sel, SPECS } from "../core/model.ts";
import { boardTree, START_W } from "../modules/plot/canvas.ts";
import {
  Editor,
  type EdState,
  initialState,
  NO_RES,
} from "../modules/plot/editor.ts";
import { EX_SECTIONS, EXERCISES } from "../modules/plot/exercises.ts";
import view from "../pages/plot.pavlus";

/** The state as a commit would leave it: the patch applied and derived. */
const commit = (s: EdState, patch: Partial<EdState>): EdState => {
  // a graph edit wipes the stale verdict, as the editor's own commit does
  const merged = {
    ...s,
    ...patch,
    ...(patch.nodes || patch.edges ? { exRes: NO_RES } : {}),
  };
  const derived = new Editor()._derive(merged);
  return { ...merged, ...derived };
};

const withSel = (s: EdState, sel: Sel): EdState => commit(s, { sel });

/** The state a commit's first effect merges in. */
const mergedOf = (effects: Effect[]): EdState =>
  (effects[0] as unknown as { value: Record<string, unknown> })
    .value as unknown as EdState;

const CHECK = { id: "checkEx" } as Message;

/** The first node in the svg tree wearing the class. */
const find = (n: SvgNode, cls: string): SvgNode | undefined => {
  if (String(n.attrs?.class ?? "").includes(cls)) return n;
  for (const k of n.children ?? []) {
    const f = find(k, cls);
    if (f) return f;
  }
  return undefined;
};

/** All the nodes in the tree wearing the class. */
const all = (n: SvgNode, cls: string): SvgNode[] => {
  const hit = String(n.attrs?.class ?? "").includes(cls) ? [n] : [];
  for (const k of n.children ?? []) hit.push(...all(k, cls));
  return hit;
};

describe("the view", () => {
  test("the minimap is there: a dot per node, a hairline per link, the window", () => {
    const h = mountView(view, initialState());
    expect(h.root.querySelector(".vp-map")).not.toBe(null);
    expect(h.root.querySelectorAll(".vp-map__dot").length).toBe(9);
    expect(h.root.querySelectorAll(".vp-map__e").length).toBe(7);
    const win = h.root.querySelector<HTMLElement>(".vp-map__view");
    expect(win?.style.left).toMatch(/px$/);
    expect(win?.style.top).toMatch(/px$/);
    h.unmount();
  });

  test("a link's hit path asks edgeClick with the link's id", () => {
    const hits = all(boardTree(initialState()), "vp-e__hit");
    // every link draws a hit path beside itself, and each asks for its own id
    expect(hits.length).toBe(initialState().edges.length);
    for (const hit of hits) {
      expect(hit.on?.click).toEqual({
        id: "edgeClick",
        payload: { id: String(hit.key).slice(1) },
        stop: true,
      });
    }
  });

  test("the inspector wears the word for what the selection is", () => {
    const h = mountView(
      view,
      withSel(initialState(), { kind: "node", id: "n1" }),
    );
    expect(h.root.querySelector(".vp-ins__type")?.textContent).toBe("array");
    h.unmount();
    const link = mountView(
      view,
      withSel(initialState(), { kind: "edge", id: "e1" }),
    );
    expect(link.root.querySelector(".vp-ins__type")?.textContent).toBe(
      "relation",
    );
    link.unmount();
  });

  test("library tiles wear the group's color and ask palDown", () => {
    const h = mountView(view, initialState());
    const add = h.root.querySelector<HTMLButtonElement>(".vp-add");
    expect(add?.classList.contains("vp-pal__chip--value")).toBe(true);
    expect(add?.querySelector(".vp-pal__glyph")?.textContent).toBe("7");
    expect(add?.getAttribute("aria-label")).toBe("Number");
    add!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("palDown");
    expect(h.messages.at(-1)?.payload).toBe("num");
    h.unmount();
  });

  test("every library tab wears its family mark and asks palTab", () => {
    const h = mountView(view, initialState());
    const tabs = [
      ...h.root.querySelectorAll<HTMLButtonElement>(".vp-lib__tab"),
    ];
    expect(tabs.map((b) => b.textContent)).toEqual([
      "in",
      "±",
      "↻",
      "λ",
      "?",
      "T",
      "⇥",
    ]);
    // the full name lives on a hover, the button still names itself
    expect(tabs.map((b) => b.dataset.tip)).toEqual([
      "Input",
      "Math",
      "Iterators",
      "Functions",
      "Conditions",
      "Text",
      "Show",
    ]);
    expect(tabs[0]?.classList.contains("is-on")).toBe(true);
    tabs[1]!.click();
    expect(h.messages.at(-1)?.id).toBe("palTab");
    expect(h.messages.at(-1)?.payload).toBe("Math");
    h.unmount();
  });

  test("the pan slides the view by the step the pointer just made", () => {
    const ed = new Editor();
    const s0 = commit(initialState(), {
      drag: { kind: "pan", cx: 100, cy: 100 },
    });
    const moved = mergedOf(
      ed.dragMove(
        { id: "dragMove", payload: { x: 140, y: 130, done: false } } as Message,
        s0,
      ),
    );
    expect(moved.vp.x).toBeCloseTo(-40 / s0.vp.z, 5);
    expect(moved.vp.y).toBeCloseTo(-30 / s0.vp.z, 5);
  });

  test("flatMap carries its mark in the icon: fm", () => {
    const s = commit(initialState(), { palTab: "Iterators" });
    const h = mountView(view, s);
    const glyphs = [...h.root.querySelectorAll(".vp-add .vp-pal__glyph")].map(
      (g) => g.textContent,
    );
    expect(glyphs).toContain("fm");
    h.unmount();
  });

  test("the library wears four sets of marks, picked by the switcher", () => {
    const ed = new Editor();
    const h = mountView(view, initialState());
    const vars = [
      ...h.root.querySelectorAll<HTMLButtonElement>(".vp-lib__var"),
    ];
    expect(vars.map((b) => b.textContent)).toEqual(["A", "B", "C", "D"]);
    expect(vars[0]?.classList.contains("is-on")).toBe(true);
    vars[1]!.click();
    expect(h.messages.at(-1)?.id).toBe("libVar");
    expect(h.messages.at(-1)?.payload).toBe("code");
    h.unmount();

    // B: the small words of the lisp
    const words = mergedOf(
      ed.libVar(
        { id: "libVar", payload: "code" } as Message,
        commit(initialState(), { palTab: "Iterators" }),
      ),
    );
    expect(words.libItems.find((i) => i.k === "flat")?.glyph).toBe("flat");
    expect(words.libCls).toBe("vp-lib is-vert vp-lib--code");
    const hw = mountView(view, words);
    expect(
      [...hw.root.querySelectorAll(".vp-add .vp-pal__glyph")].map(
        (g) => g.textContent,
      ),
    ).toContain("flat");
    hw.unmount();

    // D: the sym marks again, on solid colour — the skin carries that
    const solid = mergedOf(
      ed.libVar({ id: "libVar", payload: "duo" } as Message, words),
    );
    expect(solid.libItems.find((i) => i.k === "flat")?.glyph).toBe("fm");
    expect(solid.libCls).toContain("vp-lib--duo");

    // C: upper-case tags
    const tags = mergedOf(
      ed.libVar(
        { id: "libVar", payload: "tag" } as Message,
        commit(initialState(), { palTab: "Math" }),
      ),
    );
    expect(tags.libItems.find((i) => i.k === "mod")?.glyph).toBe("MOD");
  });

  test("the drawer hides for good, and the switcher asks it back", () => {
    const h = mountView(view, initialState());
    expect(h.root.querySelector(".vp")!.classList.contains("is-side-off")).toBe(
      false,
    );
    const hide = h.root.querySelector<HTMLButtonElement>(
      '[aria-label="Hide the panel"]',
    );
    hide!.click();
    expect(h.messages.at(-1)?.id).toBe("toggleSide");
    h.unmount();

    const off = mountView(view, commit(initialState(), { sideOpen: false }));
    expect(
      off.root.querySelector(".vp")!.classList.contains("is-side-off"),
    ).toBe(true);
    // a real hide: nothing stands in for the drawer, the switcher asks it back
    expect(off.root.querySelector(".vp-rail")).toBe(null);
    const marks = [
      ...off.root.querySelectorAll<HTMLButtonElement>(".vp-pan__btn"),
    ];
    // the mark of a hidden panel wears no aria-pressed at all
    expect(marks[0]?.hasAttribute("aria-pressed")).toBe(false);
    off.unmount();
  });

  test("the switcher of the panels hangs from the top middle and rides by its handle", () => {
    const ed = new Editor();
    const h = mountView(view, initialState());
    const pan = h.root.querySelector<HTMLElement>(".vp-pan");
    expect(pan?.getAttribute("style")).toBe(
      "transform: translate(calc(-50% + 0px), 0px)",
    );
    pan!
      .querySelector<HTMLElement>('[aria-label="Move the switcher"]')!
      .dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("panDown");
    h.unmount();

    const down = mergedOf(
      ed.panDown({ id: "panDown" } as Message, initialState()),
    );
    expect(down.drag?.kind).toBe("menu");
    const at = (x: number, y: number, done = false) =>
      ({ id: "dragMove", payload: { x, y, done } }) as Message;
    // the first move only takes the pointer: the switcher has not moved yet
    const m1 = mergedOf(ed.dragMove(at(30, 40), down));
    expect(m1.panOff).toEqual({ x: 0, y: 0 });
    const m2 = mergedOf(ed.dragMove(at(70, 90), m1));
    expect(m2.panOff).toEqual({ x: 40, y: 50 });
    expect(m2.panStyle).toBe("transform: translate(calc(-50% + 40px), 50px)");
    const up = mergedOf(ed.dragMove(at(70, 90, true), m2));
    expect(up.drag).toBe(null);
    expect(up.panOff).toEqual({ x: 40, y: 50 });
  });

  test("every mark of the switcher asks its panel in or out — even all of them", () => {
    const ed = new Editor();
    const h = mountView(view, initialState());
    const marks = [
      ...h.root.querySelectorAll<HTMLButtonElement>(".vp-pan__btn"),
    ];
    expect(marks.map((b) => b.getAttribute("aria-label"))).toEqual([
      "The learn panel",
      "The exercise's card",
      "The algorithm's demo",
      "The solution's steps",
      "The library",
    ]);
    // a shown panel wears aria-pressed (empty, as the tabs do)
    expect(marks.every((b) => b.getAttribute("aria-pressed") === "")).toBe(
      true,
    );
    marks[4]!.click();
    expect(h.messages.at(-1)?.id).toBe("panToggle");
    expect(h.messages.at(-1)?.payload).toBe("lib");
    h.unmount();

    // the library hides: a class on the panel itself, not a fold
    const noLib = mergedOf(
      ed.panToggle(
        { id: "panToggle", payload: "lib" } as Message,
        initialState(),
      ),
    );
    expect(noLib.libOpen).toBe(false);
    expect(noLib.libCls).toContain("is-off");
    expect(noLib.message).toContain("library");
    const back = mergedOf(
      ed.panToggle({ id: "panToggle", payload: "lib" } as Message, noLib),
    );
    expect(back.libCls).not.toContain("is-off");

    // the aside hides for real, the switcher asks it back
    const noSide = mergedOf(
      ed.panToggle(
        { id: "panToggle", payload: "side" } as Message,
        initialState(),
      ),
    );
    expect(noSide.sideOpen).toBe(false);
    const sideBack = mergedOf(
      ed.panToggle({ id: "panToggle", payload: "side" } as Message, noSide),
    );
    expect(sideBack.sideOpen).toBe(true);

    // the card of the exercise may hide while the steps stay asked for
    const noTask = mergedOf(
      ed.panToggle(
        { id: "panToggle", payload: "task" } as Message,
        commit(initialState(), { exId: "e01" }),
      ),
    );
    expect(noTask.taskOn).toBe(false);
    expect(noTask.task.show).toBe(false);
    // the windows stand apart: the ask hidden, the demo and the solution stay
    expect(noTask.demoOn).toBe(true);
    expect(noTask.solShow).toBe(true);
    const taskBack = mergedOf(
      ed.panToggle({ id: "panToggle", payload: "task" } as Message, noTask),
    );
    expect(taskBack.task.show).toBe(true);
  });

  test("the windows may all hide: the plot stands alone", () => {
    const bare = commit(initialState(), {
      sideOpen: false,
      taskOn: false,
      solOpen: false,
      algoOn: false,
      libOpen: false,
      exId: "a06",
    });
    expect(bare.demoOn).toBe(false);
    expect(bare.solShow).toBe(false);
    expect(bare.task.show).toBe(false);
    const h = mountView(view, bare);
    expect(h.root.querySelector(".vp")!.classList.contains("is-side-off")).toBe(
      true,
    );
    expect(h.root.querySelector(".vp-lib")!.classList.contains("is-off")).toBe(
      true,
    );
    expect(h.root.querySelector(".vp-task")).toBe(null);
    expect(h.root.querySelector(".vp-demo")).toBe(null);
    expect(h.root.querySelector(".vp-sol")).toBe(null);
    h.unmount();
  });

  test("the algorithm's demo answers to its own mark on the switcher", () => {
    const h = mountView(view, commit(initialState(), { exId: "a06" }));
    expect(h.root.querySelector(".vp-demo")).not.toBe(null);
    h.unmount();

    const off = commit(initialState(), { exId: "a06", algoOn: false });
    expect(off.demoOn).toBe(false);
    const h2 = mountView(view, off);
    expect(h2.root.querySelector(".vp-demo")).toBe(null);
    h2.unmount();

    // the windows stand apart: the solution hidden, the demo still there
    const noSol = commit(initialState(), { exId: "a06", solOpen: false });
    expect(noSol.demoOn).toBe(true);
    expect(noSol.solShow).toBe(false);
    const h3 = mountView(view, noSol);
    expect(h3.root.querySelector(".vp-demo")).not.toBe(null);
    expect(h3.root.querySelector(".vp-sol")).toBe(null);
    h3.unmount();
  });

  test("the library bar carries no pills: Clear lives in the drawer's foot", () => {
    const h = mountView(view, initialState());
    expect(h.root.querySelector(".vp-lib .vp-act")).toBe(null);
    expect(h.root.querySelector(".vp-lib__gap")).toBe(null);
    const clear = h.root.querySelector<HTMLButtonElement>(
      ".vp-side__foot .vp-act",
    );
    expect(clear?.textContent).toBe("Clear");
    clear!.click();
    expect(h.messages.at(-1)?.id).toBe("clearAll");
    h.unmount();
  });

  test("the drawer's edge is carried: the width follows the pointer, in bounds", () => {
    const ed = new Editor();
    const down = mergedOf(
      ed.sideDown({ id: "sideDown" } as Message, initialState()),
    );
    expect(down.drag?.kind).toBe("side");
    const at = (x: number, done = false) =>
      ({ id: "dragMove", payload: { x, y: 0, done } }) as Message;
    const wide = mergedOf(ed.dragMove(at(360), down));
    expect(wide.sideW).toBe(360);
    expect(wide.sideStyle).toBe("width: 360px");
    const huge = mergedOf(ed.dragMove(at(900), wide));
    expect(huge.sideW).toBe(420);
    const up = mergedOf(ed.dragMove(at(900, true), huge));
    expect(up.drag).toBe(null);
    expect(up.sideW).toBe(420);
    const thin = mergedOf(ed.dragMove(at(20), down));
    expect(thin.sideW).toBe(150);
  });

  test("the drawer wears its width, and its grip asks to be carried", () => {
    const h = mountView(view, commit(initialState(), { sideW: 240 }));
    const side = h.root.querySelector<HTMLElement>(".vp-side");
    expect(side?.getAttribute("style")).toBe("width: 240px");
    const grip = side!.querySelector<HTMLElement>(
      '[aria-label="Drag to resize the panel"]',
    );
    expect(grip).not.toBe(null);
    grip!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("sideDown");
    h.unmount();
  });

  test("the card of the exercise is carried by its header", () => {
    const ed = new Editor();
    const s0 = commit(initialState(), { exId: "e01" });
    const down = mergedOf(ed.taskDown({ id: "taskDown" } as Message, s0));
    expect(down.drag?.kind).toBe("task");
    const at = (x: number, y: number, done = false) =>
      ({ id: "dragMove", payload: { x, y, done } }) as Message;
    // the first move only takes the pointer: the card has not moved yet
    const m1 = mergedOf(ed.dragMove(at(300, 400), down));
    expect(m1.taskOff).toEqual({ x: 0, y: 0 });
    const m2 = mergedOf(ed.dragMove(at(340, 380), m1));
    expect(m2.taskOff).toEqual({ x: 40, y: -20 });
    expect(m2.taskStyle).toContain("calc(-50% + 40px), -20px");
    const up = mergedOf(ed.dragMove(at(340, 380, true), m2));
    expect(up.drag).toBe(null);
    expect(up.taskOff).toEqual({ x: 40, y: -20 });
  });

  test("the card hangs from the bottom middle and moves with its offset", () => {
    const h = mountView(view, commit(initialState(), { exId: "e01" }));
    const card = h.root.querySelector<HTMLElement>(".vp-task");
    expect(card?.getAttribute("style")).toBe(
      "transform: translate(calc(-50% + 0px), 0px)",
    );
    const head = card!.querySelector<HTMLElement>(".vp-task__head");
    head!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("taskDown");
    h.unmount();

    const moved = mountView(
      view,
      commit(initialState(), { exId: "e01", taskOff: { x: 40, y: 20 } }),
    );
    expect(
      moved.root.querySelector<HTMLElement>(".vp-task")?.getAttribute("style"),
    ).toBe("transform: translate(calc(-50% + 40px), 20px)");
    moved.unmount();
  });

  test("the wheel pans the plot however far, and Shift + wheel zooms", () => {
    const ed = new Editor();
    const s0 = initialState();
    const pan = mergedOf(
      ed.boardWheel(
        {
          id: "boardWheel",
          payload: { dx: 40, dy: -100, x: 10, y: 10, zoom: false },
        } as Message,
        s0,
      ),
    );
    expect(pan.vp.z).toBe(s0.vp.z);
    expect(pan.vp.x).toBeCloseTo(s0.vp.x + 40 / s0.vp.z, 5);
    expect(pan.vp.y).toBeCloseTo(s0.vp.y - 100 / s0.vp.z, 5);
    // it does not stop at the screen: a big scroll goes just as far
    const far = mergedOf(
      ed.boardWheel(
        {
          id: "boardWheel",
          payload: { dx: 0, dy: 90000, x: 10, y: 10, zoom: false },
        } as Message,
        pan,
      ),
    );
    expect(far.vp.y).toBeCloseTo(pan.vp.y + 90000 / pan.vp.z, 5);
    const zoom = mergedOf(
      ed.boardWheel(
        {
          id: "boardWheel",
          payload: { dx: 0, dy: -120, x: 10, y: 10, zoom: true },
        } as Message,
        s0,
      ),
    );
    expect(zoom.vp.z).toBeGreaterThan(s0.vp.z);
  });

  test("a node carried from the library is drawn as a ghost where it lands", () => {
    const s0 = initialState();
    const ghost: EdState["drag"] = {
      kind: "new",
      k: "num",
      x: 10,
      y: 20,
    };
    const drawn = find(boardTree({ ...s0, drag: ghost }), "vp-ghost");
    expect(drawn).toBeDefined();
    expect(String(drawn?.attrs?.class)).toContain("vp-n--value");
    // held by its middle: the drop centers the node on the pointer
    const box = (drawn?.children as SvgNode[] | undefined)?.find(
      (c) => String(c.attrs?.class) === "vp-n__box",
    );
    expect(Number(box?.attrs?.x)).toBe(10 - SPECS.num.w / 2);
    expect(Number(box?.attrs?.y)).toBe(20 - SPECS.num.h / 2);
    // the pointer has not moved onto the plot yet: no ghost
    const waiting: EdState["drag"] = {
      kind: "new",
      k: "num",
      x: null,
      y: null,
    };
    expect(
      find(boardTree({ ...s0, drag: waiting }), "vp-ghost"),
    ).toBeUndefined();
  });

  test("an array's items show as cells, one input each", () => {
    const h = mountView(
      view,
      withSel(initialState(), { kind: "node", id: "n1" }),
    );
    const cells = h.root.querySelectorAll<HTMLInputElement>(".vp-in--cell");
    expect([...cells].map((c) => c.value)).toEqual(["6", "2", "8", "4"]);
    cells[0]!.value = "60";
    cells[0]!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("setItem");
    expect(h.messages.at(-1)?.payload).toBe(0);
    expect(h.messages.at(-1)?.event?.value).toBe("60");
    h.unmount();
  });

  test("an object shows as rows of keys and values", () => {
    const s0 = initialState();
    const s = withSel(
      {
        ...s0,
        nodes: [
          ...s0.nodes,
          { id: "nx", kind: "obj", x: 0, y: 0, fields: [{ k: "a", v: "1" }] },
        ],
      },
      { kind: "node", id: "nx" },
    );
    const h = mountView(view, s);
    const k = h.root.querySelector<HTMLInputElement>(".vp-in--k");
    const v = h.root.querySelector<HTMLInputElement>(".vp-in--v");
    expect(k?.value).toBe("a");
    expect(v?.value).toBe("1");
    k!.value = "b";
    k!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("setKey");
    expect(h.messages.at(-1)?.payload).toBe(0);
    h.unmount();
  });

  test("the minimap takes a press; the code panel is gone", () => {
    const h = mountView(view, initialState());
    expect(h.root.querySelector(".vp-code")).toBe(null);
    const map = h.root.querySelector<HTMLElement>(".vp-map")!;
    map.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("mapDown");
    h.unmount();
  });

  test("the + of the items adds one; the Remove button asks removeSel", () => {
    const h = mountView(
      view,
      withSel(initialState(), { kind: "node", id: "n1" }),
    );
    const plus = h.root.querySelector<HTMLButtonElement>(".vp-plus");
    plus!.click();
    expect(h.messages.at(-1)?.id).toBe("addItem");
    const row = h.root.querySelector<HTMLButtonElement>(".vp-cellrow .vp-x");
    row!.click();
    expect(h.messages.at(-1)?.id).toBe("removeItem");
    expect(h.messages.at(-1)?.payload).toBe(0);
    const del = h.root.querySelector<HTMLButtonElement>(".vp-del");
    del!.click();
    expect(h.messages.at(-1)?.id).toBe("removeSel");
    h.unmount();
  });

  test("the two marks beside Learn fold and unfold every section at once", () => {
    const h = mountView(view, initialState());
    // the heading is words; the two marks beside it do the pulling
    expect(h.root.querySelector("button.vp-side__learn")).toBe(null);
    const folds = [
      ...h.root.querySelectorAll<HTMLButtonElement>(".vp-side__fold"),
    ];
    expect(folds.length).toBe(2);
    // the list starts open: one hundred fifty-one rows under sixteen headings
    expect(h.root.querySelectorAll(".vp-learn__row").length).toBe(151);
    folds[0]!.click();
    expect(h.messages.at(-1)?.id).toBe("collapseAll");
    const folded = mountView(
      view,
      commit(initialState(), {
        exCats: EX_SECTIONS.map((x) => ({ name: x.name, open: false })),
      }),
    );
    expect(folded.root.querySelectorAll(".vp-learn__row").length).toBe(0);
    expect(folded.root.querySelectorAll(".vp-learn__cat").length).toBe(
      EX_SECTIONS.length,
    );
    folds[1]!.click();
    expect(h.messages.at(-1)?.id).toBe("expandAll");
    const ed = new Editor();
    const shut = commit(initialState(), {
      exCats: EX_SECTIONS.map((x) => ({ name: x.name, open: false })),
    });
    const opened = mergedOf(ed.expandAll({ id: "expandAll" } as Message, shut));
    expect(opened.exGroups.every((g) => g.open)).toBe(true);
    expect(opened.exGroups.reduce((n, g) => n + g.rows.length, 0)).toBe(151);
    folded.unmount();
    h.unmount();
  });

  test("a section folds by its heading, even while its own exercise runs", () => {
    const ed = new Editor();
    const name = EX_SECTIONS[0]!.name;
    // e01 is on the plot, its section starts open
    const s0 = commit(initialState(), { exId: "e01" });
    const folded = mergedOf(
      ed.toggleExCat({ id: "toggleExCat", payload: name } as Message, s0),
    );
    const group = folded.exGroups.find((g) => g.name === name);
    expect(group?.open).toBe(false);
    // the active row hides with its section — no force-open while it runs
    expect(group?.rows.length).toBe(0);
    // the first section owns ten rows: one hundred forty-one stay
    const h = mountView(view, folded);
    expect(h.root.querySelectorAll(".vp-learn__row").length).toBe(141);
    // clicking the heading asks to fold the section back open
    const cat = h.root.querySelector<HTMLButtonElement>(".vp-learn__cat");
    cat!.click();
    expect(h.messages.at(-1)?.id).toBe("toggleExCat");
    expect(h.messages.at(-1)?.payload).toBe(name);
    h.unmount();
  });

  test("every section shows all one hundred fifty-one; a row asks to start", () => {
    const open = mountView(view, initialState());
    expect(open.root.querySelectorAll(".vp-learn__row").length).toBe(151);
    const first = open.root.querySelector<HTMLButtonElement>(".vp-learn__row");
    expect(first?.textContent).toContain("First sum");
    first!.click();
    expect(open.messages.at(-1)?.id).toBe("startEx");
    expect(open.messages.at(-1)?.payload).toBe("e01");
    open.unmount();
  });

  test("the algorithm's window is carried by its header, by its own offset", () => {
    const ed = new Editor();
    const s0 = commit(initialState(), { exId: "e01" });
    const down = mergedOf(ed.demoDown({ id: "demoDown" } as Message, s0));
    expect(down.drag?.kind).toBe("demo");
    const at = (x: number, y: number, done = false) =>
      ({ id: "dragMove", payload: { x, y, done } }) as Message;
    // the first move only takes the pointer: the window has not moved yet
    const m1 = mergedOf(ed.dragMove(at(300, 400), down));
    expect(m1.demoOff).toEqual({ x: 0, y: 0 });
    const m2 = mergedOf(ed.dragMove(at(340, 380), m1));
    expect(m2.demoOff).toEqual({ x: 40, y: -20 });
    expect(m2.demoStyle).toContain("translate(40px, -20px)");
    const up = mergedOf(ed.dragMove(at(340, 380, true), m2));
    expect(up.drag).toBe(null);
    expect(up.demoOff).toEqual({ x: 40, y: -20 });
    // on the page the style rides the window itself, edge clearing the drawer
    const h = mountView(
      view,
      commit(initialState(), { exId: "e01", demoOff: { x: 10, y: -6 } }),
    );
    expect(
      h.root.querySelector<HTMLElement>(".vp-demo")?.getAttribute("style"),
    ).toBe("left:188px; bottom: 156px; transform: translate(10px, -6px)");
    h.unmount();
  });

  test("the solution's window is carried by its header, by its own offset", () => {
    const ed = new Editor();
    const s0 = commit(initialState(), { exId: "e01" });
    const down = mergedOf(ed.solDown({ id: "solDown" } as Message, s0));
    expect(down.drag?.kind).toBe("sol");
    const at = (x: number, y: number, done = false) =>
      ({ id: "dragMove", payload: { x, y, done } }) as Message;
    const m1 = mergedOf(ed.dragMove(at(300, 400), down));
    expect(m1.solOff).toEqual({ x: 0, y: 0 });
    const m3 = mergedOf(ed.dragMove(at(340, 380), m1));
    expect(m3.solOff).toEqual({ x: 40, y: -20 });
    expect(m3.solStyle).toBe("transform: translate(40px, -20px)");
    const up = mergedOf(ed.dragMove(at(340, 380, true), m3));
    expect(up.drag).toBe(null);
    // on the page the style rides the window itself
    const h = mountView(
      view,
      commit(initialState(), { exId: "e01", solOff: { x: 10, y: -6 } }),
    );
    expect(
      h.root.querySelector<HTMLElement>(".vp-sol")?.getAttribute("style"),
    ).toBe("transform: translate(10px, -6px)");
    h.unmount();
  });

  test("an exercise shows its card: the brief, a Check and a Solution", () => {
    const h = mountView(view, commit(initialState(), { exId: "e01" }));
    const card = h.root.querySelector(".vp-task");
    expect(card).not.toBe(null);
    expect(card?.textContent).toContain("First sum");
    expect(card?.textContent).toContain("7 and 5");
    const buttons = [...card!.querySelectorAll("button")].map(
      (b) => b.textContent,
    );
    expect(buttons).toContain("Check");
    expect(buttons).toContain("Solution");
    // the ask, the demo and the solution live apart: a window each
    expect(card!.querySelector(".vp-demo")).toBe(null);
    expect(card!.querySelector(".vp-sol")).toBe(null);
    const demo = h.root.querySelector(".vp-demo");
    expect(demo).not.toBe(null);
    const sol = h.root.querySelector(".vp-sol");
    expect(sol).not.toBe(null);
    const shapes = demo!.querySelectorAll(
      ".vp-demo__svg rect, .vp-demo__svg circle, .vp-demo__svg line",
    );
    expect(shapes.length).toBeGreaterThan(0);
    expect(demo!.querySelector(".vp-demo__say")?.textContent).toBeTruthy();
    expect(demo!.querySelector(".vp-demo__step")?.textContent).toMatch(
      /^1 \/ \d+$/,
    );
    const check = [...card!.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent === "Check",
    )!;
    check.click();
    expect(h.messages.at(-1)?.id).toBe("checkEx");
    h.unmount();
  });

  test("Check answers on the card itself: right, then wrong, then gone", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "e01")!;

    // the solution's own graph: every check passes, and it is kept
    const good = commit(initialState(), {
      exId: "e01",
      nodes: ex.sol.nodes.map((n) => ({ ...n })),
      edges: ex.sol.edges.map((e) => ({ ...e })),
    });
    const yes = mergedOf(ed.checkEx(CHECK, good));
    expect(yes.exRes.kind).toBe("right");
    expect(yes.exRes.total).toBeGreaterThan(1);
    expect(yes.exRes.pass).toBe(yes.exRes.total);
    expect(yes.task.resCls).toBe("is-right");
    expect(yes.task.resText).toContain("✓");
    expect(yes.task.resText).toContain(
      `${yes.exRes.pass} / ${yes.exRes.total}`,
    );
    expect(yes.exDone).toContain("e01");

    // some other graph: the verdict is wrong, and the card names the case
    // where the Out and the reference parted ways
    const no = mergedOf(
      ed.checkEx(CHECK, commit(initialState(), { exId: "e01" })),
    );
    expect(no.exRes.kind).toBe("wrong");
    expect(no.task.resCls).toBe("is-wrong");
    expect(no.task.resText).toContain("case");
    expect(no.task.resText).toContain("reference");

    // a graph that only shows the answer — it passes the exercise's own
    // input but fails the next case, and the card says which one
    const fixed = commit(initialState(), {
      exId: "e01",
      nodes: [
        { id: "a", kind: "num", x: 0, y: 0, value: 7 },
        { id: "b", kind: "num", x: 0, y: 80, value: 5 },
        { id: "x", kind: "num", x: 80, y: 0, value: 12 },
        { id: "o2", kind: "out", x: 160, y: 0 },
      ],
      edges: [{ id: "w", from: "x", to: "o2", slot: 0 }],
    });
    const hmm = mergedOf(ed.checkEx(CHECK, fixed));
    expect(hmm.exRes.kind).toBe("wrong");
    expect(hmm.exRes.at).toBeGreaterThan(0);
    expect(hmm.exRes.pass).toBeLessThan(hmm.exRes.total);
    expect(hmm.task.resText).toContain("case");
    expect(hmm.task.resText).toContain("reference");

    // a graph edit wipes the stale verdict
    const edited = commit(
      { ...good, exRes: yes.exRes },
      { nodes: good.nodes.map((n) => ({ ...n })) },
    );
    expect(edited.exRes.kind).toBe("");
    expect(edited.task.resText).toBe("");
  });

  test("a walkthrough exercise builds piece by piece, and Check reads the whole", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "a06")!;
    // Solution starts the walkthrough: the plot bare, the card on step one
    const s0 = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "a06" } as Message, initialState()),
    );
    expect(s0.buildOn).toBe(true);
    expect(s0.buildIx).toBe(0);
    expect(s0.build.on).toBe(true);
    expect(s0.build.k).toBe(1);
    expect(s0.build.n).toBe(ex.build!.length);
    expect(s0.demoOn).toBe(false);
    expect(s0.fnPath.length).toBe(0);
    // Next places the pass's Function, named for the crumbs
    const s1 = mergedOf(ed.buildNext({ id: "buildNext" } as Message, s0));
    expect(s1.buildIx).toBe(1);
    expect(s1.nodes.find((n) => n.id === "pf")?.name).toBe("one pass");
    expect(s1.build.hasIO).toBe(true);
    expect(s1.build.name).toBe("one pass");
    // ◀ takes the block away but never leaves the walkthrough
    const back = mergedOf(ed.buildBack({ id: "buildBack" } as Message, s1));
    expect(back.buildIx).toBe(0);
    expect(back.buildOn).toBe(true);
    expect(back.nodes.some((n) => n.id === "pf")).toBe(false);
    // » places everything left: the whole scheme, the demo's window back
    const end = mergedOf(ed.buildEnd({ id: "buildEnd" } as Message, s1));
    expect(end.buildOn).toBe(false);
    expect(end.demoOn).toBe(true);
    expect(end.solShow).toBe(true);
    expect(end.fnPath.length).toBe(0);
    expect(end.nodes.length).toBe(ex.sol.nodes.length);
    // Check reads the whole scheme: six checks, all pass
    const chk = mergedOf(ed.checkEx({ id: "checkEx" } as Message, end));
    expect(chk.exRes.kind).toBe("right");
    expect(chk.exRes.pass).toBe(chk.exRes.total);
    expect(chk.exDone).toContain("a06");
  });

  test("the crumbs name the trail of boards, and every one is a way back", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "a06")!;
    const graph = {
      nodes: ex.sol.nodes.map((n) => JSON.parse(JSON.stringify(n)) as GNode),
      edges: ex.sol.edges.map((ed) => ({ ...ed })),
    };
    const s0 = commit(initialState(), { exId: "a06", ...graph });
    expect(s0.crumbTrail).toBe(false);
    // into one pass, then into the swap: the whole trail is named
    const s1 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "pf" } as Message, s0),
    );
    expect(s1.crumbs.map((c) => c.name)).toEqual(["plot", "one pass"]);
    const s2 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "swf" } as Message, s1),
    );
    expect(s2.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "one pass",
      "the swap",
    ]);
    expect(s2.crumbTrail).toBe(true);
    expect(s2.crumbs.map((c) => c.cls)).toEqual([
      "vp-crumb__go",
      "vp-crumb__go",
      "vp-crumb__cur",
    ]);
    // a crumb lands on its level, every board below written back
    const back = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 1 } as Message, s2),
    );
    expect(back.fnPath.length).toBe(1);
    expect(back.nodes.some((n) => n.id === "swf" && n.body)).toBe(true);
    const home = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 0 } as Message, back),
    );
    expect(home.fnPath.length).toBe(0);
    expect(home.nodes.find((n) => n.id === "pf")?.body).toBeDefined();
    // a crumb below the boards does nothing
    expect(
      ed.crumbGo({ id: "crumbGo", payload: 5 } as Message, home).length,
    ).toBe(0);
  });

  test("the walkthrough rides the solution's window: the demo hides while it runs", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "a06" } as Message, initialState()),
    );
    const s1 = mergedOf(ed.buildNext({ id: "buildNext" } as Message, s0));
    const h = mountView(view, s1);
    const card = h.root.querySelector(".vp-task")!;
    const sol = h.root.querySelector(".vp-sol")!;
    const build = sol.querySelector(".vp-build");
    expect(build).not.toBe(null);
    expect(build!.querySelector(".vp-build__step")?.textContent).toMatch(
      /^Step 2 of \d+$/,
    );
    expect(build!.querySelector(".vp-build__why")?.textContent).toBeTruthy();
    expect(build!.querySelector(".vp-build__io")?.textContent).toContain(
      "one pass",
    );
    // the demo hides while the build walks, and the two windows are apart
    expect(h.root.querySelector(".vp-demo")).toBe(null);
    // the ask stays on its own card while the steps walk
    expect(card.querySelector(".vp-task__brief")).not.toBe(null);
    expect(card.textContent).toContain("big values bubble");
    h.unmount();
    // with the walkthrough over, the demo is back on its own window
    const done = mountView(view, commit(initialState(), { exId: "a06" }));
    expect(done.root.querySelector(".vp-build")).toBe(null);
    expect(done.root.querySelector(".vp-demo")).not.toBe(null);
    expect(done.root.querySelector(".vp-task__brief")?.textContent).toContain(
      "big values bubble",
    );
    done.unmount();
  });

  test("the demo and the solution are two windows, asked for apart", () => {
    const ed = new Editor();
    // the walkthrough is on: the solution's window walks, the demo waits
    const s0 = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "a06" } as Message, initialState()),
    );
    expect(s0.solShow).toBe(true);
    expect(s0.demoOn).toBe(false);
    const h = mountView(view, s0);
    expect(h.root.querySelector(".vp-sol")).not.toBe(null);
    expect(h.root.querySelector(".vp-demo")).toBe(null);
    // no tabs: the two stand in their own windows
    expect(h.root.querySelector(".vp-steps__tab")).toBe(null);
    h.unmount();

    // the walkthrough at rest: the demo's player on its own window, the
    // solution's window offering the way in
    const rest = commit(initialState(), { exId: "a06" });
    const hd = mountView(view, rest);
    const bar = [...hd.root.querySelectorAll(".vp-demo__bar button")].map(
      (b) => b.textContent,
    );
    expect(bar).toEqual(["«", "‹", "▶", "›", "»"]);
    const hint = hd.root.querySelector(".vp-solhint");
    expect(hint).not.toBe(null);
    expect(hint?.textContent).toContain("piece by piece");
    expect(
      [...hint!.querySelectorAll("button")].map((b) => b.textContent),
    ).toContain("Start building ›");
    hd.unmount();

    // each window hides by its own mark on the switcher, the other stays
    const noDemo = mergedOf(
      ed.panToggle({ id: "panToggle", payload: "algo" } as Message, rest),
    );
    expect(noDemo.demoOn).toBe(false);
    expect(noDemo.solShow).toBe(true);
    const noSol = mergedOf(
      ed.panToggle({ id: "panToggle", payload: "sol" } as Message, rest),
    );
    expect(noSol.solOpen).toBe(false);
    expect(noSol.solShow).toBe(false);
    expect(noSol.demoOn).toBe(true);
  });

  test("a solution without a walkthrough offers the whole scheme", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "e01" } as Message, initialState()),
    );
    expect(s0.buildOn).toBe(false);
    expect(s0.hasBuild).toBe(false);
    // both windows stand: the demo plays, the solution offers the whole scheme
    expect(s0.demoOn).toBe(true);
    expect(s0.solShow).toBe(true);
    const h = mountView(view, s0);
    const hint = h.root.querySelector(".vp-solhint");
    expect(hint).not.toBe(null);
    expect(hint?.textContent).toContain("whole");
    expect(
      [...hint!.querySelectorAll("button")].map((b) => b.textContent),
    ).toContain("Show the scheme");
    h.unmount();
  });

  test("the solution centers in the room the open aside leaves", () => {
    const ed = new Editor();
    const aside = { ...initialState(), sideOpen: true, sideW: 260 };
    const s = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "e01" } as Message, aside),
    );
    // the fit never zooms in past natural size
    expect(s.vp.z).toBeLessThanOrEqual(1);
    // every node of the solution lands right of the aside, with air
    const ex = EXERCISES.find((x) => x.id === "e01")!;
    for (const n of ex.sol.nodes) {
      const px = (n.x - s.vp.x) * s.vp.z;
      expect(px).toBeGreaterThanOrEqual(260);
    }
    // the middle of the scheme lands on the middle of what is left
    const minX = Math.min(...ex.sol.nodes.map((n) => n.x));
    const maxX = Math.max(...ex.sol.nodes.map((n) => n.x + nodeW(n)));
    const cx = (minX + maxX) / 2;
    const left = 260 + 16;
    expect((cx - s.vp.x) * s.vp.z).toBeCloseTo(left + (START_W - left) / 2, 5);
  });

  test("the wizard shows a step: the family, the tile, the spot — then lands it", () => {
    const ed = new Editor();
    const s0 = mergedOf(
      ed.solveEx({ id: "solveEx", payload: "a06" } as Message, initialState()),
    );
    const show = { id: "wizShow" } as Message;
    const tick = { id: "wizTick" } as Message;
    // the first step places the pass's Function: the library turns to it
    const s1 = mergedOf(ed.wizShow(show, s0));
    expect(s1.wiz).toEqual({ phase: 0 });
    expect(s1.palTab).toBe("Functions");
    expect(s1.wizOn).toBe(true);
    expect(s1.wizHot).toBe("fn");
    expect(s1.wizMark).toBe(null);
    // no clock drives the walk: no beat is armed to take the words away
    expect(JSON.stringify(ed.wizShow(show, s0))).not.toContain("wizTick");
    const h = mountView(view, s1);
    // the family tab wears the light, then the tile: no drawn cursor
    const hotTab = h.root.querySelector<HTMLElement>(".vp-lib__tab.is-wiz");
    expect(hotTab?.dataset.tip).toBe("Functions");
    const hot = h.root.querySelector<HTMLButtonElement>(".vp-add.is-wiz");
    expect(hot?.getAttribute("aria-label")).toBe("Function");
    expect(h.root.querySelector(".vp-wiz-tip")?.textContent).toContain(
      "Functions",
    );
    const bar = [...h.root.querySelectorAll(".vp-build__bar button")].map(
      (b) => b.textContent,
    );
    expect(bar).toContain("Next ›");
    expect(bar).toContain("✦ Show");
    h.unmount();
    // three beats for a placed block: two presses walk, the last one lands
    // it — and pressing Show again walks the same beats as a tick would
    const s2 = mergedOf(ed.wizTick(tick, s1));
    expect(s2.wiz).toEqual({ phase: 1 });
    const s2b = mergedOf(ed.wizShow(show, s1));
    expect(s2b.wiz).toEqual({ phase: 1 });
    const s3 = mergedOf(ed.wizTick(tick, s2));
    expect(s3.wiz).toEqual({ phase: 2 });
    expect(s3.wizTip?.text).toContain("Function that will hold the pass");
    // the third beat lights the empty spot the block will land on
    expect(s3.wizMark?.part).toBe("spot");
    expect(find(boardTree(s3), "vp-wiz-spot")).not.toBe(undefined);
    const s4 = mergedOf(ed.wizTick(tick, s3));
    expect(s4.wiz).toBe(null);
    expect(s4.buildIx).toBe(1);
    expect(s4.nodes.find((n) => n.id === "pf")?.name).toBe("one pass");
    // the next block puts the wizard away
    const gone = mergedOf(ed.buildNext({ id: "buildNext" } as Message, s1));
    expect(gone.wiz).toBe(null);
    expect(gone.buildIx).toBe(1);
    // a wire is walked in two beats: from the output, then to the input
    let at = s0;
    for (let i = 0; i < 6; i++)
      at = mergedOf(ed.buildNext({ id: "buildNext" } as Message, at));
    expect(at.buildIx).toBe(6);
    const w1 = mergedOf(ed.wizShow(show, at));
    expect(w1.palTab).toBe("Input"); // a wire points: the library stays put
    expect(w1.wizTip?.text).toContain("Drag a wire from x");
    // the light falls on the port the wire starts from, then the one it lands on
    expect(w1.wizMark?.part).toBe("out");
    expect(
      all(boardTree(w1), "vp-port--out").some((p) =>
        String(p.attrs?.class).includes("is-wiz"),
      ),
    ).toBe(true);
    const w2 = mergedOf(ed.wizTick(tick, w1));
    expect(w2.wizTip?.text).toContain("feeds In x");
    expect(w2.wizMark?.part).toBe("in");
    expect(
      all(boardTree(w2), "vp-port--in").some((p) =>
        String(p.attrs?.class).includes("is-wiz"),
      ),
    ).toBe(true);
    const w3 = mergedOf(ed.wizTick(tick, w2));
    expect(w3.wiz).toBe(null);
    expect(w3.buildIx).toBe(7);
  });

  test("the library rides by its top strip, and its edge draws it wide", () => {
    const ed = new Editor();
    const h = mountView(view, initialState());
    const drag = h.root.querySelector('[aria-label="Move the library"]');
    expect(drag).not.toBe(null);
    // standing tall, the toolbar draws no wider: no size handle
    expect(h.root.querySelector('[aria-label="Resize the library"]')).toBe(
      null,
    );
    drag!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("libDown");
    h.unmount();
    // lying flat, the size handle rides the edge again
    const flat0 = commit(initialState(), { libVert: false });
    const hf = mountView(view, flat0);
    const size = hf.root.querySelector('[aria-label="Resize the library"]');
    expect(size).not.toBe(null);
    size!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(hf.messages.at(-1)?.id).toBe("libSize");
    hf.unmount();

    const at = (x: number, y = 0, done = false) =>
      ({ id: "dragMove", payload: { x, y, done } }) as Message;
    // the first move only takes the pointer: the panel has not moved yet
    const down = mergedOf(ed.libDown({ id: "libDown" } as Message, flat0));
    const m1 = mergedOf(ed.dragMove(at(300, 400), down));
    expect(m1.libOff).toEqual({ x: 0, y: 0 });
    const m2 = mergedOf(ed.dragMove(at(360, 430), m1));
    expect(m2.libOff).toEqual({ x: 60, y: 30 });
    expect(m2.libStyle).toContain("calc(-50% + 60px), 30px");
    expect(m2.libStyle).toContain("width: 680px");
    const up = mergedOf(ed.dragMove(at(360, 430, true), m2));
    expect(up.drag).toBe(null);

    // the edge: every step of the pointer widens or narrows the panel
    const sizing = mergedOf(ed.libSize({ id: "libSize" } as Message, flat0));
    const s1 = mergedOf(ed.dragMove(at(700), sizing));
    expect(s1.libW).toBe(680);
    const s2 = mergedOf(ed.dragMove(at(780), s1));
    expect(s2.libW).toBe(760);
    expect(s2.libStyle).toContain("width: 760px");
    const s3 = mergedOf(ed.dragMove(at(80), s2));
    expect(s3.libW).toBe(420);
    const s4 = mergedOf(ed.dragMove(at(2000), s3));
    expect(s4.libW).toBe(1200);
  });

  test("the trail left is remembered once: the crumbs lead back inside", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "a06")!;
    const graph = {
      nodes: ex.sol.nodes.map((n) => JSON.parse(JSON.stringify(n)) as GNode),
      edges: ex.sol.edges.map((ed) => ({ ...ed })),
    };
    const s0 = commit(initialState(), { exId: "a06", ...graph });
    // in one pass, in the swap, then up to the plot by the crumb
    const s1 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "pf" } as Message, s0),
    );
    const s2 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "swf" } as Message, s1),
    );
    const home = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 0 } as Message, s2),
    );
    expect(home.fnPath.length).toBe(0);
    expect(home.crumbBack).toEqual(["pf", "swf"]);
    // the remembered trail shows on the plot: both crumbs are ways back in
    expect(home.crumbTrail).toBe(true);
    expect(home.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "one pass",
      "the swap",
    ]);
    expect(home.crumbs.map((c) => c.cls)).toEqual([
      "vp-crumb__cur",
      "vp-crumb__go",
      "vp-crumb__go",
    ]);
    // a click on the swap's crumb walks both boards back in
    const deep = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 2 } as Message, home),
    );
    expect(deep.fnPath.map((f) => f.id)).toEqual(["pf", "swf"]);
    expect(deep.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "one pass",
      "the swap",
    ]);
    expect(deep.crumbs.at(-1)?.cls).toBe("vp-crumb__cur");
    // the plain exit remembers as well, and a click only one crumb deep lands there
    const out = mergedOf(ed.exitFn({ id: "exitFn" } as Message, deep));
    expect(out.crumbBack).toEqual(["pf", "swf"]);
    // up one level from the swap: the swap stays in the trail, a way back in
    expect(out.fnPath.map((f) => f.id)).toEqual(["pf"]);
    expect(out.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "one pass",
      "the swap",
    ]);
    expect(out.crumbs.map((c) => c.cls)).toEqual([
      "vp-crumb__go",
      "vp-crumb__cur",
      "vp-crumb__go",
    ]);
    // from the plot, a click one crumb deep walks only the first board back in
    const mid = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 1 } as Message, home),
    );
    expect(mid.fnPath.map((f) => f.id)).toEqual(["pf"]);
    // and from there too, the deeper crumb still leads on down
    expect(mid.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "one pass",
      "the swap",
    ]);
    expect(mid.crumbs[1]?.cls).toBe("vp-crumb__cur");
    expect(mid.crumbs[2]?.cls).toBe("vp-crumb__go");
    // a level the trail does not reach does nothing
    expect(
      ed.crumbGo({ id: "crumbGo", payload: 5 } as Message, home).length,
    ).toBe(0);
  });

  test("every level keeps the way down: the deep trail shows till another child comes in", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "c01")!;
    const graph = {
      nodes: ex.sol.nodes.map((n) => JSON.parse(JSON.stringify(n)) as GNode),
      edges: ex.sol.edges.map((ed) => ({ ...ed })),
    };
    let s = commit(initialState(), { exId: "c01", ...graph });
    for (const id of ["f1", "f2", "f3", "f4"])
      s = mergedOf(
        ed.nodeEnter({ id: "nodeEnter", payload: id } as Message, s),
      );
    expect(s.crumbBack).toEqual(["f1", "f2", "f3", "f4"]);
    // up one, from two deep to three deep: two deep stays in the trail
    const up = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 3 } as Message, s),
    );
    expect(up.fnPath.map((f) => f.id)).toEqual(["f1", "f2", "f3"]);
    expect(up.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "three deep",
      "two deep",
    ]);
    expect(up.crumbs[3]?.cls).toBe("vp-crumb__cur");
    expect(up.crumbs.at(-1)?.cls).toBe("vp-crumb__go");
    // a click on the deep crumb walks back in
    const down = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 4 } as Message, up),
    );
    expect(down.fnPath.map((f) => f.id)).toEqual(["f1", "f2", "f3", "f4"]);
    expect(down.crumbs.at(-1)?.cls).toBe("vp-crumb__cur");
    // all the way out: the whole way down stays on the trail
    const home = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 0 } as Message, down),
    );
    expect(home.fnPath.length).toBe(0);
    expect(home.crumbBack).toEqual(["f1", "f2", "f3", "f4"]);
    expect(home.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "three deep",
      "two deep",
    ]);
    // back in, one level: the deeper crumbs still lead on
    const in1 = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 1 } as Message, home),
    );
    expect(in1.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "three deep",
      "two deep",
    ]);
    // a different child entered: the trail now remembers that one only
    const deep2 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "f2" } as Message, in1),
    );
    expect(deep2.crumbBack).toEqual(["f1", "f2"]);
    expect(deep2.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
    ]);
    expect(deep2.crumbs.at(-1)?.cls).toBe("vp-crumb__cur");
  });

  test("side rooms on the third level: the trail swaps to the newest child", () => {
    const ed = new Editor();
    const ex = EXERCISES.find((x) => x.id === "c01")!;
    const graph = {
      nodes: ex.sol.nodes.map((n) => JSON.parse(JSON.stringify(n)) as GNode),
      edges: ex.sol.edges.map((e) => ({ ...e })),
    };
    let s = commit(initialState(), { exId: "c01", ...graph });
    for (const id of ["f1", "f2", "f3", "f4"])
      s = mergedOf(
        ed.nodeEnter({ id: "nodeEnter", payload: id } as Message, s),
      );
    // up to the third level's board: the deep way is still remembered
    const up = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 2 } as Message, s),
    );
    expect(up.fnPath.map((f) => f.id)).toEqual(["f1", "f2"]);
    expect(up.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "three deep",
      "two deep",
    ]);
    // a side room is another child: the trail swaps to it
    const side = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "g1" } as Message, up),
    );
    expect(side.crumbBack).toEqual(["f1", "f2", "g1"]);
    expect(side.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "double",
    ]);
    expect(side.crumbs.at(-1)?.cls).toBe("vp-crumb__cur");
    // out of the side room: it stays remembered
    const back = mergedOf(
      ed.crumbGo({ id: "crumbGo", payload: 2 } as Message, side),
    );
    expect(back.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "double",
    ]);
    // into the chain again: the trail is the deep way once more
    const chain = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "f3" } as Message, back),
    );
    expect(chain.crumbBack).toEqual(["f1", "f2", "f3"]);
    expect(chain.crumbs.map((c) => c.name)).toEqual([
      "plot",
      "five deep",
      "four deep",
      "three deep",
    ]);
  });

  test("another child in the same board replaces the remembered way", () => {
    const ed = new Editor();
    const fnOf = (id: string, name: string, withBody: boolean): GNode => ({
      id,
      kind: "fn",
      x: 0,
      y: 0,
      name,
      ...(withBody
        ? {
            body: {
              nodes: [
                { id: `${id}x`, kind: "arg", x: 0, y: 0, name: "x" },
                { id: `${id}r`, kind: "out", x: 200, y: 0 },
              ],
              edges: [],
            },
          }
        : {}),
    });
    const s0 = commit(initialState(), {
      nodes: [fnOf("fa", "alpha", true), fnOf("fb", "beta", false)],
      edges: [],
    });
    const s1 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "fa" } as Message, s0),
    );
    const s2 = mergedOf(ed.exitFn({ id: "exitFn" } as Message, s1));
    expect(s2.crumbs.map((c) => c.name)).toEqual(["plot", "alpha"]);
    // beta is entered instead: the trail now leads to beta, not alpha
    const s3 = mergedOf(
      ed.nodeEnter({ id: "nodeEnter", payload: "fb" } as Message, s2),
    );
    expect(s3.crumbBack).toEqual(["fb"]);
    expect(s3.crumbs.map((c) => c.name)).toEqual(["plot", "beta"]);
    const s4 = mergedOf(ed.exitFn({ id: "exitFn" } as Message, s3));
    expect(s4.crumbs.map((c) => c.name)).toEqual(["plot", "beta"]);
  });

  test("the library stands tall from the start, and lays flat by the turn", () => {
    const ed = new Editor();
    const h = mountView(view, initialState());
    // standing tall from the start: a narrow toolbar, no size handle
    expect(h.root.querySelector(".vp-lib.is-vert")).not.toBe(null);
    expect(h.root.querySelector(".vp-lib__size")).toBe(null);
    const turn = h.root.querySelector<HTMLButtonElement>(".vp-lib__turn");
    expect(turn?.dataset.tip).toBe("Lay the library flat");
    expect(turn?.textContent?.trim()).toBe("≡");
    turn!.click();
    expect(h.messages.at(-1)?.id).toBe("libTurn");
    h.unmount();

    const flat = mergedOf(
      ed.libTurn({ id: "libTurn" } as Message, initialState()),
    );
    expect(flat.libVert).toBe(false);
    expect(flat.libHoriz).toBe(true);
    expect(flat.libStyle).toContain("width: 680px");
    // flat too, the tabs wear marks: the name lives on a hover now
    expect(flat.libTabs.map((t) => t.lbl)).toEqual([
      "in",
      "±",
      "↻",
      "λ",
      "?",
      "T",
      "⇥",
    ]);
    expect(flat.libTabs.every((t) => t.name === t.lbl)).toBe(false);

    const hv = mountView(view, flat);
    const bar = hv.root.querySelector(".vp-lib");
    expect(bar?.classList.contains("is-vert")).toBe(false);
    // the size handle is back: a flat panel draws wider
    expect(hv.root.querySelector(".vp-lib__size")).not.toBe(null);
    const tab = hv.root.querySelector<HTMLElement>(".vp-lib__tab.is-on");
    expect(tab?.dataset.tip).toBe("Input");
    expect(tab?.hasAttribute("title")).toBe(false);
    expect(tab?.textContent?.trim()).toBe("in");
    expect(hv.root.querySelectorAll(".vp-lib__items .vp-add").length).toBe(4);
    const turn2 = hv.root.querySelector<HTMLButtonElement>(".vp-lib__turn");
    expect(turn2?.textContent?.trim()).toBe("⋮");
    turn2!.click();
    expect(hv.messages.at(-1)?.id).toBe("libTurn");
    hv.unmount();

    // turned back, the panel stands tall again: the narrow style, left-centred
    const back = mergedOf(ed.libTurn({ id: "libTurn" } as Message, flat));
    expect(back.libVert).toBe(true);
    expect(back.libHoriz).toBe(false);
    expect(back.libStyle).toContain("width: 56px");
    expect(back.libStyle).toContain("top:50%");
    expect(back.libTabs.map((t) => t.lbl)).toEqual([
      "in",
      "±",
      "↻",
      "λ",
      "?",
      "T",
      "⇥",
    ]);
  });
});

describe("the preview of a Function", () => {
  const fnNode = (): GNode => ({
    id: "f",
    kind: "fn",
    x: 0,
    y: 0,
    name: "twice",
    body: {
      nodes: [
        { id: "x", kind: "arg", x: 40, y: 40, name: "x" },
        {
          id: "g",
          kind: "fn",
          x: 40,
          y: 140,
          body: {
            nodes: [{ id: "y", kind: "arg", x: 20, y: 20, name: "y" }],
            edges: [],
          },
        },
        { id: "r", kind: "out", x: 420, y: 40 },
      ],
      edges: [{ id: "e1", from: "x", to: "r", slot: 0 }],
    },
  });
  const home = commit(initialState(), { nodes: [fnNode()], edges: [] });

  test("the button unfolds the body into a dotted frame, and folds it back", () => {
    const ed = new Editor();
    const on = mergedOf(
      ed.pvToggle({ id: "pvToggle", payload: { id: "f" } } as Message, home),
    );
    expect(on.nodes[0]!.pv?.on).toBe(true);
    const off = mergedOf(
      ed.pvToggle({ id: "pvToggle", payload: { id: "f" } } as Message, on),
    );
    expect(off.nodes[0]!.pv?.on).toBe(false);
    // open again: the frame sizes itself to its scheme, nothing kept
    const again = mergedOf(
      ed.pvToggle({ id: "pvToggle", payload: { id: "f" } } as Message, off),
    );
    expect(again.nodes[0]!.pv?.on).toBe(true);
    // a block that is no Function, or one without a scheme, does nothing
    const plain = commit(home, {
      nodes: [{ id: "n", kind: "num", x: 0, y: 0 }],
    });
    expect(
      ed.pvToggle({ id: "pvToggle", payload: { id: "n" } } as Message, plain)
        .length,
    ).toBe(0);
  });

  test("a Function nested in the frame unfolds by its path, and folds by it too", () => {
    const ed = new Editor();
    const on = mergedOf(
      ed.pvToggle({ id: "pvToggle", payload: { id: "f" } } as Message, home),
    );
    // the nested button says where it stands: inside f
    const deep = mergedOf(
      ed.pvToggle(
        {
          id: "pvToggle",
          payload: { id: "g", path: ["f"] },
        } as Message,
        on,
      ),
    );
    expect(deep.nodes[0]!.body!.nodes.find((n) => n.id === "g")!.pv?.on).toBe(
      true,
    );
    // and it folds by the same path, the frame around it standing
    const up = mergedOf(
      ed.pvToggle(
        {
          id: "pvToggle",
          payload: { id: "g", path: ["f"] },
        } as Message,
        deep,
      ),
    );
    expect(up.nodes[0]!.body!.nodes.find((n) => n.id === "g")!.pv?.on).toBe(
      false,
    );
    expect(up.nodes[0]!.pv?.on).toBe(true);
    // a path that leads nowhere does nothing
    expect(
      ed.pvToggle(
        {
          id: "pvToggle",
          payload: { id: "g", path: ["zz"] },
        } as Message,
        on,
      ).length,
    ).toBe(0);
  });
});

describe("the Function's inputs in the inspector", () => {
  const fnState = (params?: GNode["params"]): EdState => {
    const s = initialState();
    const nodes: GNode[] = [
      ...s.nodes,
      {
        id: "fx",
        kind: "fn",
        x: 0,
        y: 0,
        name: "twice",
        expr: "(* x 2)",
        ...(params ? { params } : {}),
      },
    ];
    return withSel({ ...s, nodes }, { kind: "node", id: "fx" });
  };

  test("every input wears its kind chips and an example field", () => {
    const h = mountView(view, fnState());
    expect(h.root.querySelectorAll(".vp-fnp__row").length).toBe(2);
    expect(h.root.querySelectorAll(".vp-chip").length).toBe(10);
    expect(h.root.querySelectorAll(".vp-chip.is-on").length).toBe(2);
    expect(h.root.querySelectorAll(".vp-in--ex").length).toBe(2);
    h.unmount();
  });

  test("a chip asks setFnType with its row and kind; the field asks setFnEx", () => {
    const h = mountView(view, fnState());
    const chips = [...h.root.querySelectorAll<HTMLButtonElement>(".vp-chip")];
    chips.find((b) => b.textContent === "num")!.click();
    expect(h.messages.at(-1)?.id).toBe("setFnType");
    expect(h.messages.at(-1)?.payload).toBe("0|num");
    const ex = h.root.querySelectorAll<HTMLInputElement>(".vp-in--ex")[1]!;
    ex.value = "[1, 2]";
    ex.dispatchEvent(new Event("input", { bubbles: true }));
    expect(h.messages.at(-1)?.id).toBe("setFnEx");
    expect(h.messages.at(-1)?.payload).toBe(1);
    h.unmount();
  });

  test("a kind picked lights its chip and lands on the node", () => {
    const ed = new Editor();
    const picked = mergedOf(
      ed.setFnType(
        { id: "setFnType", payload: "1|list" } as Message,
        fnState(),
      ),
    );
    expect(picked.nodes.find((n) => n.id === "fx")?.params?.[1]).toEqual({
      name: "y",
      type: "list",
      ex: "",
    });
    const h = mountView(view, withSel(picked, { kind: "node", id: "fx" }));
    const lit = [
      ...h.root.querySelectorAll<HTMLButtonElement>(".vp-chip.is-on"),
    ];
    expect(lit.map((b) => b.textContent)).toEqual(["any", "list"]);
    h.unmount();
  });

  test("an example typed lands on the node", () => {
    const ed = new Editor();
    const typed = mergedOf(
      ed.setFnEx(
        { id: "setFnEx", payload: 0, event: { value: "7" } } as Message,
        fnState(),
      ),
    );
    expect(typed.nodes.find((n) => n.id === "fx")?.params?.[0]?.ex).toBe("7");
  });

  test("examples answer for the inputs while the Function is composed", () => {
    const ed = new Editor();
    const fnNode: GNode = {
      id: "fx",
      kind: "fn",
      x: 0,
      y: 0,
      name: "f",
      body: {
        nodes: [
          { id: "ax", kind: "arg", x: 0, y: 0, name: "x" },
          { id: "ay", kind: "arg", x: 0, y: 40, name: "y" },
          { id: "ad", kind: "add", x: 60, y: 20 },
          { id: "oo", kind: "out", x: 140, y: 20 },
        ],
        edges: [
          { id: "e1", from: "ax", to: "ad", slot: 0 },
          { id: "e2", from: "ay", to: "ad", slot: 1 },
          { id: "e3", from: "ad", to: "oo", slot: 0 },
        ],
      },
      params: [
        { name: "x", type: "num", ex: "7" },
        { name: "y", type: "num", ex: "5" },
      ],
    };
    const s = {
      ...initialState(),
      nodes: fnNode.body!.nodes,
      edges: fnNode.body!.edges,
      fnPath: [{ id: "fx", nodes: [fnNode], edges: [] }],
      sel: { kind: "node", id: "ad" },
    } as EdState;
    const res = ed._deriveEval(s);
    expect(res.vals.ad).toBe("12");
    expect(res.vals.oo).toBe("12");
    expect(res.errs).toEqual({});
    // and with no examples and no wires, the body stays quiet: a definition
    // is never called, so it never complains about its inputs
    const quiet = ed._deriveEval({
      ...s,
      fnPath: [
        { id: "fx", nodes: [{ ...fnNode, params: undefined }], edges: [] },
      ],
    });
    expect(quiet.errs).toEqual({});
    expect(quiet.vals.ad).toBe("");
  });
});
