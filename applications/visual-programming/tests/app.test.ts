// @vitest-environment jsdom

// The whole page mounted for real — the same plugins as the app runs with
// (store, dom, svg, time, storage, document, router) — so the wiring of the
// plot is tested end to end: a press on the cloth of the plot pans the view,
// a press on the minimap pans it too, and a press on a node carries the node
// with the pointer.

import { createApp, paintOnWrite } from "@pavlus/client";
import {
  createDocumentPlugin,
  createLocalStoragePlugin,
  createRouterPlugin,
  createStorePlugin,
  createSvgPlugin,
  createTimePlugin,
  DomPlugin,
} from "@pavlus/client/plugins";
import type { SvgNode } from "@pavlus/client/plugins/svg";
import { describe, expect, test } from "vitest";
import { boardTree, START_H, START_W } from "../modules/plot/canvas.ts";
import type { EdState } from "../modules/plot/editor.ts";
import { Editor, initialState } from "../modules/plot/editor.ts";

const settle = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 20));
};

const boot = (): { store: ReturnType<typeof createStorePlugin<EdState>> } => {
  document.body.innerHTML = '<div id="app"></div>';
  // jsdom has no hit testing: the drag says what it is over through this
  (
    document as unknown as { elementFromPoint: () => Element | null }
  ).elementFromPoint = () => document.querySelector(".vp-cv") ?? null;
  const store = createStorePlugin<EdState>(initialState());
  createApp<EdState>({
    app: paintOnWrite(new Editor()),
    plugins: {
      store,
      dom: new DomPlugin(),
      svg: createSvgPlugin(),
      time: createTimePlugin(),
      localstorage: createLocalStoragePlugin(),
      document: createDocumentPlugin(),
      router: createRouterPlugin(),
    },
    mount: "#app",
  });
  return { store };
};

/** A pointer press, shaped like the browser's (a MouseEvent with a place). */
const press = (el: Element, x: number, y: number): void => {
  el.dispatchEvent(
    new MouseEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
};
const move = (x: number, y: number): void => {
  window.dispatchEvent(
    new MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y }),
  );
};
const release = (x: number, y: number): void => {
  window.dispatchEvent(
    new MouseEvent("pointerup", { bubbles: true, clientX: x, clientY: y }),
  );
};

describe("the cloth of the plot", () => {
  test("it covers the view even zoomed all the way out", () => {
    const s = initialState();
    const tree = boardTree({
      nodes: s.nodes,
      edges: s.edges,
      vp: { ...s.vp, z: 0.2 },
      sel: s.sel,
      drag: null,
      vals: {},
      errs: {},
      fnPath: [],
    });
    // the world (and the cloth with it) lives in a group under the root
    const deepFind = (n: SvgNode, cls: string): SvgNode | undefined => {
      if (n.attrs?.class === cls) return n;
      for (const c of n.children ?? []) {
        const hit = deepFind(c, cls);
        if (hit) return hit;
      }
      return undefined;
    };
    const bg = deepFind(tree, "vp-bg");
    expect(bg).toBeTruthy();
    const a = bg!.attrs as unknown as Record<string, number>;
    // the view shows the world from vp.x to vp.x + W/z: the cloth must hold
    // all of it, at any zoom (a small cloth left the corners dead to a press)
    expect(a.x).toBeLessThanOrEqual(s.vp.x);
    expect(a.y).toBeLessThanOrEqual(s.vp.y);
    expect(a.x + a.width).toBeGreaterThanOrEqual(s.vp.x + START_W / 0.2);
    expect(a.y + a.height).toBeGreaterThanOrEqual(s.vp.y + START_H / 0.2);
  });
});

describe("the whole page", () => {
  test("a press on the cloth pans the view with the pointer", async () => {
    const { store } = boot();
    await settle();
    // the plot is on the page: the cloth takes the whole view
    const bg = document.querySelector(".vp-bg");
    expect(bg).not.toBe(null);
    const before = { ...store.getState().vp };
    expect(store.getState().drag).toBe(null);

    press(bg!, 300, 200);
    expect(store.getState().drag?.kind).toBe("pan");
    move(360, 220); // +60 right, +20 down: the world goes the other way
    const after = { ...store.getState().vp };
    expect(after.x).toBeCloseTo(before.x - 60, 5);
    expect(after.y).toBeCloseTo(before.y - 20, 5);
    expect(after.z).toBe(before.z);

    release(360, 220);
    expect(store.getState().drag).toBe(null);
    const held = { ...store.getState().vp };
    expect(held.x).toBeCloseTo(before.x - 60, 5);
  });

  test("a pan adds up every step of the drag, however many moves it takes", async () => {
    const { store } = boot();
    await settle();
    const bg = document.querySelector(".vp-bg");
    expect(bg).not.toBe(null);
    const before = { ...store.getState().vp };

    press(bg!, 300, 200);
    move(360, 220); // the first step: -60, -20
    move(390, 240); // the second step: -30 more, -20 more
    move(420, 260); // the third: -30 more, -20 more
    const after = { ...store.getState().vp };
    expect(after.x).toBeCloseTo(before.x - 120, 5);
    expect(after.y).toBeCloseTo(before.y - 60, 5);

    // the pointer may wander over the panels and back: the steps still add up
    move(200, 260);
    move(210, 250);
    const wandered = { ...store.getState().vp };
    expect(wandered.x).toBeCloseTo(before.x + 90, 5);
    expect(wandered.y).toBeCloseTo(before.y - 50, 5);

    release(210, 250);
    expect(store.getState().drag).toBe(null);
  });

  test("a press on the minimap pans the view too", async () => {
    const { store } = boot();
    await settle();
    const map = document.querySelector(".vp-map");
    expect(map).not.toBe(null);
    const before = { ...store.getState().vp };
    press(map!, 100, 50);
    expect(store.getState().drag?.kind).toBe("map");
    move(110, 60);
    const after = { ...store.getState().vp };
    // the map's box is 0×0 in jsdom, so the step is odd — but it is a step
    expect(after.x === before.x && after.y === before.y).toBe(false);
    release(110, 60);
    expect(store.getState().drag).toBe(null);
  });

  test("the middle button pans from anywhere, even on a node", async () => {
    const { store } = boot();
    await settle();
    const node = document.querySelector("#vp-n-n1");
    expect(node).not.toBe(null);
    const vpBefore = { ...store.getState().vp };
    const nodeBefore = store.getState().nodes.find((n) => n.id === "n1")!;
    node!.dispatchEvent(
      new MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 100,
        button: 1,
        buttons: 4,
      }),
    );
    expect(store.getState().drag?.kind).toBe("pan");
    move(140, 130);
    const vpAfter = { ...store.getState().vp };
    expect(vpAfter.x).toBeCloseTo(vpBefore.x - 40, 5);
    expect(vpAfter.y).toBeCloseTo(vpBefore.y - 30, 5);
    release(140, 130);
    // the node held still: the middle button was the plot's, not the node's
    const nodeAfter = store.getState().nodes.find((n) => n.id === "n1")!;
    expect([nodeAfter.x, nodeAfter.y]).toEqual([nodeBefore.x, nodeBefore.y]);
  });

  test("a press on a node carries the node with the pointer", async () => {
    const { store } = boot();
    await settle();
    const node = document.querySelector("#vp-n-n1");
    expect(node).not.toBe(null);
    const at = (): { x: number; y: number } => {
      const n = store.getState().nodes.find((n) => n.id === "n1")!;
      return { x: n.x, y: n.y };
    };
    const before = at();
    press(node!, 100, 100);
    expect(store.getState().drag?.kind).toBe("node");
    move(140, 130);
    // mid-drag the place rides in the drag (the picture draws from it)
    const d = store.getState().drag;
    if (d?.kind !== "node") throw new Error("the drag is gone");
    expect(d.x).toBeCloseTo(before.x + 40, 5);
    expect(d.y).toBeCloseTo(before.y + 30, 5);
    release(140, 130);
    expect(store.getState().drag).toBe(null);
    expect(at()).toEqual({ x: d.x, y: d.y });
  });
});
