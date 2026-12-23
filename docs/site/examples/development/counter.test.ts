// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { compileToView } from "@pavlus/client/compiler";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { expect, test, vi } from "vitest";
import { Counter, type Count } from "./counter.ts";
import { increment } from "./increment.ts";
import { createReportPlugin, withReport } from "./report.ts";
import { effectsFor, withStateAndView } from "./state-view.ts";
import { startCounter } from "./start.ts";

const source = readFileSync(import.meta.dirname + "/counter.pavlus", "utf8");
const view = compileToView<Count>(source);

test("the class and both functions produce the same two effects", () => {
  const counter = new Counter(view);
  const prev = Object.freeze({ count: 4 });
  const click = { id: "increment" };
  expect(counter.calculateNextState(click, prev)).toEqual({ count: 5 });

  const wrapped = withStateAndView(view, ({ id }, state) =>
    id === "increment" ? { count: state.count + 1 } : state,
  );
  const expected = increment(view)(click, prev);
  expect(expected).toMatchObject([
    { plugin: "store", type: "set", value: { count: 5 } },
    { plugin: "dom", type: "update", patches: [{ op: "text", text: "5" }] },
  ]);
  for (const handle of [wrapped, counter.dispatch]) {
    expect(handle(click, prev)).toEqual(expected);
    expect(handle({ id: "unknown" }, prev)).toEqual([]);
    expect(handle(click, { count: 19 })[0].value).toEqual({ count: 20 });
    expect(handle(click, prev)).toEqual(expected);
  }
});

test("invisible changes only write state and no-ops do nothing", () => {
  const prev = { count: 4, note: "first" };
  const next = { ...prev, note: "second" };
  expect(effectsFor(view, prev, next)).toEqual([store.set(next)]);
  expect(effectsFor(view, prev, prev)).toEqual([]);
});

test("the plugin can write to a test array using only its effect", () => {
  const counter = new Counter(view);
  const decorated = withReport(counter.dispatch);
  const click = { id: "increment" };
  const state = { count: 7 };
  expect(decorated(click, state)).toEqual(counter.dispatch(click, state));
  expect(decorated({ id: "report" }, state)).toEqual([
    { plugin: "report", type: "write", count: 7 },
  ]);
  const values: number[] = [];
  const report = createReportPlugin((n) => values.push(n));
  report.handle({ plugin: "report", type: "write", count: 7 }, vi.fn());
  expect(values).toEqual([7]);
});

test("one click returns sibling effects and report leaves the counter alone", () => {
  const root = document.createElement("main");
  const steps: string[][] = [];
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const app = startCounter(root, view, ({ id }, effects) => {
    steps.push([id, ...effects.map((e) => e.plugin + "." + e.type)]);
  });
  try {
    const [minus, plus, reset, report] = root.querySelectorAll("button");
    const count = root.querySelector("output")!;
    expect(count.textContent).toBe("4");
    plus.click();
    report.click();
    expect(count.textContent).toBe("5");
    expect(log).toHaveBeenCalledExactlyOnceWith(5);
    minus.click();
    expect(count.textContent).toBe("4");
    reset.click();
    expect(steps).toEqual([
      ["mounted"],
      ["increment", "store.set", "dom.update"],
      ["report", "report.write"],
      ["decrement", "store.set", "dom.update"],
      ["reset"],
    ]);
  } finally {
    app.dispose();
    log.mockRestore();
  }
});
