import { describe, it, expect } from "vitest";
import results from "../../benchmarks/results.json" with { type: "json" };
import snapshots from "../../benchmarks/snapshots.json" with { type: "json" };
import dashboard from "../../benchmarks/dashboard.json" with { type: "json" };
import {
  apply,
  command,
  dashboard as createDashboard,
} from "../../benchmarks/dashboard/model.js";
import {
  initial,
  select,
  keyed,
  handle,
  type State,
} from "./performance-app.ts";

const frameworks = ["Angular", "Pavlus", "React", "Solid", "Svelte", "Vue"];

describe("performance summary", () => {
  it("opens on snapshot milliseconds with the fastest edit time first", () => {
    const matrix = select(initial);
    expect(matrix.snapshot).toBe(true);
    const index = matrix.columns.findIndex((column) => column.order);
    expect(matrix.columns[index]).toMatchObject({
      id: "edit100000",
      order: "ascending",
    });
    const times = matrix.rows.map((row) => row.cells[index].value);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
  });

  it("compares six frameworks and shows the JS worker only for fresh arrays", () => {
    for (const mode of ["snapshot", "targeted", "fresh", "speedup"] as const) {
      const { rows } = select({ ...initial, mode });
      const expected =
        mode === "fresh" ? [...frameworks, "Pavlus · Worker"] : frameworks;
      expect(rows.map((row) => row.name).sort()).toEqual(expected.toSorted());
    }
  });

  it("uses each implementation's own measured medians for every speedup", () => {
    const matrix = select({ ...initial, mode: "speedup", descending: true });
    const snapshot = select(initial);
    const targeted = select({ ...initial, mode: "targeted" });
    for (const run of [results, ...results.larger]) {
      for (const name of frameworks) {
        const before = run.snapshot.find((row) => row.name === name)!;
        const after = run.targeted.find((row) => row.name === name)!;
        for (const op of Object.keys(keyed) as (keyof typeof keyed)[]) {
          const value = (view: typeof matrix) =>
            view.rows
              .find((row) => row.name === name)!
              .cells.find((cell) => cell.id === op + run.size)!.value;
          expect(value(snapshot)).toBe(before[op]);
          expect(value(targeted)).toBe(after[op]);
          expect(value(matrix)).toBe(before[op] / after[op]);
        }
      }
    }
  });
  it("keeps the worker run with the matching fresh-array tests", () => {
    const matrix = select({ ...initial, mode: "fresh" });
    for (const row of snapshots.rows) {
      if (row.name.includes("Wasm")) continue;
      const name = row.name.replace("Pavlus TS", "Pavlus");
      const actual = matrix.rows.find((r) => r.name === name)!;
      for (const op of ["toFront", "toEnd", "both", "edit", "same"] as const) {
        expect(actual.cells.find((c) => c.id === op + row.size)?.value).toBe(
          row[op],
        );
      }
    }
  });
});

describe("dashboard performance", () => {
  function change(state: State, id: string, payload: string) {
    const [effect] = handle({ id, payload }, state);
    expect(effect).toMatchObject({ plugin: "store", type: "merge" });
    return { ...state, ...(effect.value as Partial<State>) };
  }

  it("resets list-only options when switching workloads", () => {
    const board = change(
      { ...initial, mode: "fresh", size: 1000 },
      "workload",
      "#dashboard",
    );
    const view = select(board);
    expect(view.modes.map((m) => m.id)).toEqual([
      "snapshot",
      "targeted",
      "speedup",
    ]);
    expect(view.columns.find((c) => c.order)?.id).toBe("tick1440");
    expect(view.sizes.map((s) => s.size)).toEqual([24, 96, 1440]);
    expect(change(board, "workload", "#lists")).toEqual(initial);
  });

  it("matches the recorded snapshot, targeted and speedup values for every series", () => {
    const board = change(initial, "workload", "#dashboard");
    for (const mode of ["snapshot", "targeted", "speedup"] as const) {
      const { rows } = select(change(board, "mode", mode));
      expect(rows.map((r) => r.name).sort()).toEqual(frameworks);
      for (const run of dashboard.runs) {
        for (const row of rows) {
          const before = run.snapshot.find((r) => r.name === row.name)!;
          const after = run.targeted.find((r) => r.name === row.name)!;
          for (const op of ["metric", "tick", "alert", "refresh"] as const) {
            const value = row.cells.find(
              (cell) => cell.id === op + run.size,
            )!.value;
            expect(value).toBeGreaterThan(0);
            expect(value).toBe(
              mode === "speedup"
                ? before[op] / after[op]
                : mode === "snapshot"
                  ? before[op]
                  : after[op],
            );
          }
        }
      }
    }
  });

  it("preserves unaffected chart records and keeps all keys on a full refresh", () => {
    const start = createDashboard(96);
    const metric = apply(start, command(start, "metric", 1));
    expect(metric.online).toBe(start.online + 1);
    expect(metric.bars).toBe(start.bars);
    const tick = apply(metric, command(metric, "tick", 2));
    expect(tick.requests).toBeGreaterThan(metric.requests);
    expect(tick.bars[94]).toBe(start.bars[94]);
    expect(tick.bars[95].height).not.toBe(start.bars[95].height);
    const alert = apply(tick, command(tick, "alert", 3));
    expect(alert.alert).toBe(true);
    expect(alert.bars).toBe(tick.bars);
    const refresh = apply(alert, command(alert, "refresh", 4));
    expect(refresh).toEqual(createDashboard(96, 4));
    expect(refresh.bars.map((b) => b.id)).toEqual(start.bars.map((b) => b.id));
  });
});
