// The geometry of the plot: the window is fixed (the board, pixel for pixel),
// the world slides under it by a style transform, and the pointer's board
// pixels are taken into the world in one place (`toWorld`).

import type { SvgNode } from "@pavlus/client/plugins/svg";
import { describe, expect, test } from "vitest";
import {
  type GEdge,
  type GNode,
  IN_Y,
  NO_SEL,
  nodeH,
  nodeW,
  OUT_Y,
  PV,
  type Sel,
} from "../core/model.ts";
import {
  type Board,
  boardTree,
  fitView,
  flowHues,
  linkPath,
  toWorld,
  viewBoxOf,
  worldStyle,
} from "../modules/plot/canvas.ts";
import { initialState } from "../modules/plot/editor.ts";

describe("the plot draws a fixed window and moves the world by style", () => {
  test("the window of the plot is the board itself, pixel for pixel", () => {
    expect(viewBoxOf({ x: 100, y: 50, z: 2, w: 800, h: 600 })).toBe(
      "0 0 800 600",
    );
    // before its box is measured, the board starts this big
    expect(viewBoxOf({ x: 100, y: 50, z: 2 })).toBe("0 0 1180 740");
  });

  test("the world slides by the opposite of the view, scaled", () => {
    expect(worldStyle({ x: 100, y: 50, z: 2, w: 800, h: 600 })).toBe(
      "transform:translate(-200px, -100px) scale(2);transform-origin:0 0",
    );
    // a pan or a zoom always changes the style: the paint follows it
    expect(worldStyle({ x: 100.04, y: 50, z: 2, w: 800, h: 600 })).not.toBe(
      worldStyle({ x: 100, y: 50, z: 2, w: 800, h: 600 }),
    );
  });

  test("the board's pixels are taken into the world in one place", () => {
    const at = toWorld({ x: 100, y: 50, z: 2 }, 40, 30);
    expect(at.x).toBe(120);
    expect(at.y).toBe(65);
  });

  test("the tree carries the window on the root and the world in a group", () => {
    const s = initialState();
    const tree = boardTree(s);
    expect(tree.attrs?.viewBox).toBe(viewBoxOf(s.vp));
    const world = tree.children?.[0];
    expect(world?.tag).toBe("g");
    expect(world?.attrs?.class).toBe("vp-w");
    expect(world?.attrs?.style).toBe(worldStyle(s.vp));
  });
});

describe("the fit shows every node, centered in the room the panels leave", () => {
  const v = { x: 0, y: 0, z: 1, w: 1180, h: 740 };
  const nodes: GNode[] = [
    { id: "a", kind: "num", x: 0, y: 0, value: 1 },
    { id: "b", kind: "num", x: 400, y: 200, value: 2 },
  ];

  test("without a safe area, the whole board is the room", () => {
    const f = fitView(v, nodes);
    expect(f.z).toBeGreaterThan(1);
    // the middle of the scheme lands on the middle of the board
    const cx = (0 + 400 + nodeW(nodes[1]!)) / 2;
    const cy = (0 + 200 + nodeH(nodes[1]!)) / 2;
    expect((cx - f.x) * f.z).toBeCloseTo(1180 / 2, 5);
    expect((cy - f.y) * f.z).toBeCloseTo(740 / 2, 5);
    // and the pad keeps every node inside
    expect((0 - f.x) * f.z).toBeGreaterThanOrEqual(0);
  });

  test("an open aside takes its width: the scheme centers right of it", () => {
    const left = 276;
    const f = fitView(v, nodes, { x: left, w: 1180 - left, maxZ: 1 });
    expect(f.z).toBe(1);
    const cx = (0 + 400 + nodeW(nodes[1]!)) / 2;
    expect((cx - f.x) * f.z).toBeCloseTo(left + (1180 - left) / 2, 5);
    // the pad alone may reach left of the safe edge — the nodes may not
    expect((0 - f.x) * f.z).toBeGreaterThanOrEqual(left + 48);
  });

  test("a wide scheme zooms out till it fits the safe area", () => {
    const wide: GNode[] = [
      { id: "a", kind: "num", x: 0, y: 0, value: 1 },
      { id: "b", kind: "num", x: 4000, y: 0, value: 2 },
    ];
    const left = 276;
    const f = fitView(v, wide, { x: left, w: 1180 - left, maxZ: 1 });
    expect(f.z).toBeLessThanOrEqual((1180 - left) / (4000 + 96));
    expect((4000 - f.x) * f.z).toBeLessThanOrEqual(1180);
    expect((0 - f.x) * f.z).toBeGreaterThanOrEqual(left);
  });

  test("a small scheme never zooms in past its natural size", () => {
    const tiny: GNode[] = [{ id: "a", kind: "num", x: 0, y: 0, value: 1 }];
    expect(fitView(v, tiny, { maxZ: 1 }).z).toBe(1);
    expect(fitView(v, tiny).z).toBeGreaterThan(1);
  });
});

describe("the Out draws as big as its answer", () => {
  /** The first node in the tree wearing the class. */
  const find = (n: SvgNode, cls: string): SvgNode | undefined => {
    if (String(n.attrs?.class ?? "").includes(cls)) return n;
    for (const k of n.children ?? []) {
      const f = find(k, cls);
      if (f) return f;
    }
    return undefined;
  };
  /** All the texts in the tree wearing the class. */
  const textsOf = (n: SvgNode, cls: string): SvgNode[] => {
    const hit = String(n.attrs?.class ?? "").includes(cls) ? [n] : [];
    for (const k of n.children ?? []) hit.push(...textsOf(k, cls));
    return hit;
  };
  const boardOf = (nodes: GNode[], vals: Record<string, string>): Board => ({
    nodes,
    edges: [],
    vp: { x: 0, y: 0, z: 1 },
    sel: NO_SEL,
    drag: null,
    vals,
    errs: {},
    fnPath: [],
  });

  test("a long answer grows the box and wraps to rows that fit", () => {
    const long = "[10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130]";
    const tree = boardTree(
      boardOf([{ id: "o", kind: "out", x: 0, y: 0 }], { o: long }),
    );
    const box = find(tree, "vp-n__box");
    const w = nodeW({ id: "o", kind: "out", x: 0, y: 0 }, long);
    expect(Number(box?.attrs?.width)).toBe(w);
    expect(w).toBeGreaterThan(124);
    const rows = textsOf(tree, "vp-n__val");
    expect(rows.length).toBeGreaterThan(1);
    const fit = Math.floor((w - 22) / 6.8);
    for (const r of rows)
      expect(String(r.children?.[0]).length).toBeLessThanOrEqual(fit);
  });

  test("a short answer keeps the box, one row at the bottom", () => {
    const tree = boardTree(
      boardOf([{ id: "o", kind: "out", x: 0, y: 0 }], { o: "7" }),
    );
    const box = find(tree, "vp-n__box");
    expect(Number(box?.attrs?.width)).toBe(124);
    expect(Number(box?.attrs?.height)).toBe(46);
    const rows = textsOf(tree, "vp-n__val");
    expect(rows.length).toBe(1);
    expect(Number(rows[0]!.attrs?.y)).toBe(46 - 11);
  });

  test("an error on the Out wraps too, and paints the rows as errors", () => {
    const quiet = boardTree(
      boardOf([{ id: "o", kind: "out", x: 0, y: 0 }], {}),
    );
    // nothing comes in, nothing is said
    expect(find(quiet, "vp-n__val")).toBe(undefined);
    const errs = boardOf([{ id: "o", kind: "out", x: 0, y: 0 }], {});
    errs.errs = { o: "nothing comes in, so there is nothing to show here" };
    const errTree = boardTree(errs);
    const rows = textsOf(errTree, "vp-n__val--err");
    expect(rows.length).toBeGreaterThan(1);
  });
});

describe("the Function's insides: stubs on its inputs, a preview on the plot", () => {
  const find = (n: SvgNode, cls: string): SvgNode | undefined => {
    if (String(n.attrs?.class ?? "").includes(cls)) return n;
    for (const k of n.children ?? []) {
      const f = find(k, cls);
      if (f) return f;
    }
    return undefined;
  };
  const boardOf = (nodes: GNode[], fnPath: { id: string }[] = []): Board => ({
    nodes,
    edges: [],
    vp: { x: 0, y: 0, z: 1 },
    sel: NO_SEL,
    drag: null,
    vals: {},
    errs: {},
    fnPath,
  });
  /** All the nodes wearing the class, by the whole class name. */
  const all = (n: SvgNode, cls: string): SvgNode[] => {
    const hit = String(n.attrs?.class ?? "")
      .split(" ")
      .includes(cls)
      ? [n]
      : [];
    for (const k of n.children ?? []) hit.push(...all(k, cls));
    return hit;
  };
  const arg = (id: string, x: number, y: number): GNode => ({
    id,
    kind: "arg",
    x,
    y,
  });

  test("inside a Function, an input wears a loose dotted stub on its left", () => {
    const inBoard = boardOf([arg("x", 40, 40)], [{ id: "f" }]);
    const stub = find(boardTree(inBoard), "vp-stub");
    expect(stub).not.toBe(undefined);
    expect(String(stub?.attrs?.d)).toContain(`M10 ${40 + OUT_Y}`);
    const end = find(boardTree(inBoard), "vp-stub__end");
    expect(Number(end?.attrs?.cx)).toBe(10);
    expect(Number(end?.attrs?.cy)).toBe(40 + OUT_Y);
    // on the plot itself, no stub: the input is a block like the rest
    expect(find(boardTree(boardOf([arg("x", 40, 40)])), "vp-stub")).toBe(
      undefined,
    );
  });

  test("a Function opened shows its scheme in a dotted frame, at its true size", () => {
    const fn: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      name: "twice",
      body: {
        nodes: [arg("x", 40, 40), { id: "r", kind: "out", x: 420, y: 40 }],
        edges: [{ id: "e1", from: "x", to: "r", slot: 0 }],
      },
      pv: { on: true, w: 300, h: 200 },
    };
    const tree = boardTree(boardOf([fn]));
    const frame = find(tree, "vp-pv");
    expect(frame).not.toBe(undefined);
    // the frame hangs under the block and fits its whole scheme
    expect(Number(frame?.attrs?.x)).toBe(0);
    expect(Number(frame?.attrs?.y)).toBe(64 + PV.gap);
    expect(Number(frame?.attrs?.width)).toBe(566);
    expect(Number(frame?.attrs?.height)).toBe(86);
    // the name of the Function names the frame
    const name = find(tree, "vp-pv__name");
    expect(name?.text).toBe("twice");
    // the body stands inside at its true size: a slide, no scale
    const c = find(tree, "vp-pv__c");
    expect(String(c?.attrs?.transform)).toBe("translate(4 64)");
    expect(find(tree, "vp-e")).not.toBe(undefined);
    expect(find(tree, "vp-n__box")).not.toBe(undefined);
    // an input in the frame wears its loose stub, as inside a Function
    expect(find(tree, "vp-stub")).not.toBe(undefined);
    // the frame wears the interface: a dot for the input, one for the answer
    expect(find(tree, "vp-pv__port")).not.toBe(undefined);
    expect(find(tree, "vp-pv__port--out")).not.toBe(undefined);
    // the fold takes the frame away, by the block it belongs to
    const x = find(tree, "vp-pv__x");
    expect(x?.on?.click).toEqual({
      id: "pvToggle",
      payload: { id: "f" },
      stop: true,
    });
    // shut again: nothing draws
    const shut = boardTree(boardOf([{ ...fn, pv: { ...fn.pv!, on: false } }]));
    expect(find(shut, "vp-pv")).toBe(undefined);
  });

  test("a Function inside the frame unfolds too, and its buttons tell where they stand", () => {
    const inner: GNode = {
      id: "g",
      kind: "fn",
      x: 60,
      y: 60,
      body: { nodes: [arg("y", 20, 20)], edges: [] },
      pv: { on: true, w: 200, h: 200 },
    };
    const fn: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      body: { nodes: [inner], edges: [] },
      pv: { on: true, w: 300, h: 300 },
    };
    const tree = boardTree(boardOf([fn]));
    // both frames draw, one inside the other
    expect(all(tree, "vp-pv").length).toBe(2);
    // the fold of the nested frame says where it was met: inside f
    const xs = all(tree, "vp-pv__x");
    expect(xs[0]?.on?.click).toEqual({
      id: "pvToggle",
      payload: { id: "f" },
      stop: true,
    });
    expect(xs[1]?.on?.click).toEqual({
      id: "pvToggle",
      payload: { id: "g", path: ["f"] },
      stop: true,
    });
    // the block of the nested Function carries the same address on its button
    const pvButtons = all(tree, "vp-n__pv");
    expect(pvButtons.at(-1)?.on?.click).toEqual({
      id: "pvToggle",
      payload: { id: "g", path: ["f"] },
      stop: true,
    });
  });

  test("the Function block wears the button that opens its preview", () => {
    const fn: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      body: { nodes: [], edges: [] },
    };
    const btn = find(boardTree(boardOf([fn])), "vp-n__pv");
    expect(btn?.on?.click).toEqual({
      id: "pvToggle",
      payload: { id: "f" },
      stop: true,
    });
    expect(String(btn?.children?.[1]?.text)).toBe("+");
    // a block that is no Function wears no button
    expect(find(boardTree(boardOf([arg("x", 0, 0)])), "vp-n__pv")).toBe(
      undefined,
    );
  });
});

describe("the links: smooth bends, quiet hues, pins at their ends", () => {
  /** All the nodes in the tree wearing the class, in draw order. */
  const allOf = (n: SvgNode, cls: string): SvgNode[] => {
    const hit = String(n.attrs?.class ?? "").includes(cls) ? [n] : [];
    for (const k of n.children ?? []) hit.push(...allOf(k, cls));
    return hit;
  };
  const num = (id: string, x: number, y: number): GNode => ({
    id,
    kind: "num",
    x,
    y,
    value: 1,
  });
  const boardOf = (
    nodes: GNode[],
    edges: GEdge[],
    sel: Sel = NO_SEL,
  ): Board => ({
    nodes,
    edges,
    vp: { x: 0, y: 0, z: 1 },
    sel,
    drag: null,
    vals: {},
    errs: {},
    fnPath: [],
  });

  test("a link leaves and lands along the blocks' sides, and a backwards one swings wide", () => {
    // half as far as the link runs: the smooth s
    expect(linkPath({ x: 100, y: 100 }, { x: 300, y: 140 })).toBe(
      "M100 100 C200 100, 200 140, 300 140",
    );
    // a link that runs backwards swings wide instead of folding flat
    expect(linkPath({ x: 300, y: 100 }, { x: 100, y: 140 })).toBe(
      "M300 100 C400 100, 0 140, 100 140",
    );
  });

  test("the hue runs with the flow: through a block it carries on, a new source starts its own", () => {
    const nodes: GNode[] = [
      num("a", 0, 0),
      num("b", 200, 0),
      { id: "c", kind: "add", x: 400, y: 0 },
      { id: "d", kind: "out", x: 600, y: 0 },
    ];
    const edges: GEdge[] = [
      { id: "e1", from: "a", to: "c", slot: 0 },
      { id: "e2", from: "b", to: "c", slot: 1 },
      { id: "e3", from: "c", to: "d", slot: 0 },
    ];
    const hues = flowHues(nodes, edges);
    // one flow: a's colour rides through the add to the answer
    expect(hues.get("e1")).toBe(hues.get("e3"));
    // the second source starts a hue of its own
    expect(hues.get("e2")).not.toBe(hues.get("e1"));
    // the same picture paints the same hues
    expect(flowHues(nodes, edges)).toEqual(hues);
  });

  test("where flows melt together, the block carries the hue of its first input", () => {
    const nodes: GNode[] = [
      num("a", 0, 0),
      num("b", 200, 0),
      { id: "c", kind: "add", x: 400, y: 0 },
      { id: "d", kind: "out", x: 600, y: 0 },
    ];
    const edges: GEdge[] = [
      // b feeds the first input, a the second: the add wears b's hue onward
      { id: "e1", from: "b", to: "c", slot: 0 },
      { id: "e2", from: "a", to: "c", slot: 1 },
      { id: "e3", from: "c", to: "d", slot: 0 },
    ];
    const hues = flowHues(nodes, edges);
    expect(hues.get("e3")).toBe(hues.get("e1"));
    expect(hues.get("e3")).not.toBe(hues.get("e2"));
  });

  test("a source with two links out gives every branch a hue of its own", () => {
    const nodes: GNode[] = [
      num("a", 0, 0),
      { id: "b", kind: "add", x: 300, y: 0 },
      { id: "c", kind: "mul", x: 300, y: 140 },
    ];
    const edges: GEdge[] = [
      { id: "e1", from: "a", to: "b", slot: 0 },
      { id: "e2", from: "a", to: "c", slot: 0 },
    ];
    const hues = flowHues(nodes, edges);
    expect(hues.get("e1")).not.toBe(hues.get("e2"));
  });

  test("where links cross, the warm ones pass under the cool ones, and the chosen one above all", () => {
    // four flows from four sources: e1 and e2 take the cool hues, e3 and e4
    // the warm ones
    const nodes: GNode[] = [
      num("a", 0, 0),
      num("b", 200, 0),
      num("c", 400, 0),
      num("d", 600, 0),
      { id: "t1", kind: "out", x: 800, y: 0 },
      { id: "t2", kind: "out", x: 800, y: 120 },
      { id: "t3", kind: "out", x: 800, y: 240 },
      { id: "t4", kind: "out", x: 800, y: 360 },
    ];
    const edges: GEdge[] = [
      { id: "e1", from: "a", to: "t1", slot: 0 },
      { id: "e2", from: "b", to: "t2", slot: 0 },
      { id: "e3", from: "c", to: "t3", slot: 0 },
      { id: "e4", from: "d", to: "t4", slot: 0 },
    ];
    const hues = flowHues(nodes, edges);
    expect(hues.get("e1")).toBeLessThan(2);
    expect(hues.get("e2")).toBeLessThan(2);
    expect(hues.get("e3")).toBeGreaterThanOrEqual(2);
    expect(hues.get("e4")).toBeGreaterThanOrEqual(2);
    const drawn = allOf(boardTree(boardOf(nodes, edges)), "vp-e--h").map(
      (p) => p.key,
    );
    expect(drawn).toEqual(["Ee3", "Ee4", "Ee1", "Ee2"]);
    const held = boardOf(nodes, edges, { kind: "edge", id: "e1" });
    expect(allOf(boardTree(held), "vp-e--h").map((p) => p.key)).toEqual([
      "Ee3",
      "Ee4",
      "Ee2",
      "Ee1",
    ]);
  });

  test("every link wears a pin at each end, above the blocks", () => {
    const nodes = [num("a", 40, 40), num("b", 300, 120)];
    const edges: GEdge[] = [{ id: "e1", from: "a", to: "b", slot: 1 }];
    const tree = boardTree(boardOf(nodes, edges));
    const pins = allOf(tree, "vp-pin");
    expect(pins.length).toBe(2);
    // the pins draw in the layer above the blocks
    const kids = tree.children?.[0]?.children ?? [];
    const firstPin = kids.findIndex((k) =>
      String(k.attrs?.class ?? "").includes("vp-pin"),
    );
    const lastBlock = kids.reduce(
      (at, k, i) => (String(k.attrs?.class ?? "").includes("vp-n") ? i : at),
      -1,
    );
    expect(firstPin).toBeGreaterThan(lastBlock);
    // the pins sit where the link starts and where it lands
    expect(Number(pins[0]?.attrs?.cx)).toBe(40 + nodeW(nodes[0]!));
    expect(Number(pins[0]?.attrs?.cy)).toBe(40 + OUT_Y);
    expect(Number(pins[1]?.attrs?.cx)).toBe(300);
    expect(Number(pins[1]?.attrs?.cy)).toBe(120 + IN_Y[1]);
  });
});
