// Tree-shaken from normal builds. All timing below runs inside Chromium.
import type { EngineHandle, Effect, Message, Patch } from "@pavlus/client";
import {
  type StorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import type { Row, State } from "../frontend/model.ts";

let lastPatches: Patch[] = [];
export function observe(_msg: Message, effects: Effect[]) {
  for (const effect of effects)
    if (effect.plugin === "dom" && effect.type === "update")
      lastPatches = effect.patches as Patch[];
}
function stats(values: number[]) {
  values.sort((a, b) => a - b);
  const p = (n: number) =>
    Number(values[Math.ceil(values.length * n) - 1].toFixed(3));
  return { p50: p(0.5), p95: p(0.95) };
}
const frame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function probe(engine: EngineHandle, state: StorePlugin<State>) {
  const setRows = (rows: Row[]) =>
    engine.perform(store.set("rows", rows, { onSuccess: "paint" }));
  return async (size: number, samples: number) => {
    const select = document.querySelector<HTMLSelectElement>(
      '[aria-label="Rows per page"]',
    )!;
    const container = document.querySelector<HTMLElement>("#results")!;
    select.value = String(size);
    const start = performance.now();
    select.dispatchEvent(new Event("change", { bubbles: true }));
    while (state.getState().loading) {
      if (performance.now() - start > 30000)
        throw Error("List request timed out");
      await frame();
    }
    const original = state.getState().rows;
    if (original.length !== size || container.childElementCount !== size)
      throw Error("Incomplete product list");
    const last = container.lastElementChild!;
    last.getBoundingClientRect();
    const loadMs = Math.round(performance.now() - start);
    const target = container.children[1];
    const label = original[1].name + " (edited)";
    const results = [];
    for (const move of [false, true]) {
      const sync: number[] = [],
        layout: number[] = [];
      const expected = move ? "move,text" : "text";
      for (let i = -5; i < samples; i++) {
        await frame();
        lastPatches = [];
        const t = performance.now();
        const next = original.slice();
        next[1] = { ...original[1], name: label };
        if (move) next.unshift(next.pop()!);
        setRows(next);
        const commit = performance.now();
        target.getBoundingClientRect();
        const done = performance.now();
        if (i >= 0) {
          sync.push(commit - t);
          layout.push(done - t);
        }
        const ops = lastPatches.map((p) => p.op).join(",");
        if (
          ops !== expected ||
          container.children[move ? 2 : 1] !== target ||
          target.querySelector("b")?.textContent !== label ||
          (move && container.firstElementChild !== last)
        )
          throw Error("Unexpected DOM changes: " + ops);
        setRows(original);
        if (
          container.lastElementChild !== last ||
          target.querySelector("b")?.textContent !== original[1].name
        )
          throw Error("Row identity lost on reset");
      }
      results.push({
        size,
        loadMs,
        operation: move ? "move + edit" : "edit",
        patches: expected,
        samples,
        sync: stats(sync),
        layout: stats(layout),
      });
    }
    return results;
  };
}
declare global {
  interface Window {
    measureStockroom: ReturnType<typeof probe>;
  }
}
export function instrument(engine: EngineHandle, state: StorePlugin<State>) {
  window.measureStockroom = probe(engine, state);
}
