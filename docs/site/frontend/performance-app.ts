import type { AppFn } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { apply, command, dashboard } from "../../benchmarks/dashboard/model.js";
import traffic from "../../benchmarks/dashboard.json" with { type: "json" };
import results from "../../benchmarks/results.json" with { type: "json" };
import snapshots from "../../benchmarks/snapshots.json" with { type: "json" };

const modes = {
  snapshot: "Snapshot · ms",
  targeted: "Targeted · ms",
  fresh: "Fresh arrays · ms",
  speedup: "Speedup",
};
type Mode = keyof typeof modes;
export const keyed = {
  insert: "Insert",
  edit: "Edit",
  move: "Move",
  clear: "Clear",
};
const actions = {
  metric: "One metric",
  tick: "Live tick",
  alert: "Alert",
  refresh: "Full refresh",
};
const fresh = {
  edit: "Edit",
  same: "No change",
  both: "Move + edit",
  toFront: "Last to first + edit",
  toEnd: "First to last + undo edit",
};
// Saved runs may also contain the Rust guide's main thread and worker adapters.
const javascript = ({ name }: { name: string }) =>
  !name.startsWith("Pavlus Wasm");
export const runs = [results, ...results.larger].map((run) => ({
  ...run,
  snapshot: run.snapshot.filter(javascript),
  targeted: run.targeted.filter(javascript),
}));
type Measurement<K extends string> = Record<K, number> & {
  name: string;
  version: string;
};

function suite<K extends string>(
  operations: Record<K, string>,
  runs: {
    size: number;
    snapshot: Measurement<NoInfer<K>>[];
    targeted: Measurement<NoInfer<K>>[];
  }[],
) {
  const keys = Object.keys(operations) as K[];
  const sizes = runs.map(({ size }) => ({
    size,
    label: size.toLocaleString("en-US"),
  }));
  const rows = runs[0].snapshot.map(({ name, version }) => {
    const values = runs.map((run) => {
      const match = (row: Measurement<K>) =>
        row.name === name && row.version === version;
      const snapshot = run.snapshot.find(match);
      const targeted = run.targeted.find(match);
      if (!snapshot || !targeted)
        throw Error(
          `Missing matching measurements for ${name} at size ${run.size}`,
        );
      return { snapshot, targeted, size: run.size };
    });
    return {
      name,
      version,
      cells: keys.flatMap((op) =>
        values.map(({ snapshot, targeted, size }) => ({
          op,
          size,
          snapshot: snapshot[op],
          targeted: targeted[op],
        })),
      ),
    };
  });
  const largest = Math.max(...sizes.map((s) => s.size));
  const ranking = runs.map((run, i) => ({
    size: sizes[i].label,
    selected: run.size === largest,
    modes: (["snapshot", "targeted"] as const).map((mode) => ({
      mode,
      charts: keys.map((key) => {
        const sorted = run[mode].toSorted((a, b) => a[key] - b[key]);
        const fastest = sorted[0][key];
        const rows = sorted.map(({ name, [key]: time }) => ({
          name,
          rank: sorted.findIndex((other) => other[key] === time) + 1,
          pavlus: name === "Pavlus",
          time,
          bar: `width:${time === fastest ? 100 : (100 * fastest) / time}%`,
        }));
        return { key, title: operations[key], rows };
      }),
    })),
  }));
  return { sizes, rows, operations, largest, ranking };
}

const lists = suite(keyed, runs);
const dashboards = suite(actions, traffic.runs);
const sizes = lists.sizes;
const freshRows = snapshots.rows
  .filter((r) => r.size === sizes[0].size && javascript(r))
  .map(({ name, version }) => ({
    name: name.replace("Pavlus TS", "Pavlus"),
    version,
    cells: (Object.keys(fresh) as (keyof typeof fresh)[]).flatMap((op) =>
      sizes.map(({ size }) => {
        const row = snapshots.rows.find(
          (r) => r.name === name && r.size === size && r.version === version,
        );
        if (!row)
          throw Error(`Missing fresh snapshot for ${name} at ${size} rows`);
        return { op, size, fresh: row[op] };
      }),
    ),
  }));

export type State = {
  dashboard: boolean;
  demo: ReturnType<typeof dashboard>;
  step: number;
  mode: Mode;
  size: number;
  op: string;
  sortSize: number;
  descending: boolean;
};

export const initial: State = {
  dashboard: false,
  demo: dashboard(24),
  step: 0,
  mode: "snapshot",
  size: 0,
  op: "edit",
  sortSize: lists.largest,
  descending: false,
};

export const handle: AppFn<State> = ({ id, payload, event }, s) => {
  if (id === "workload") {
    const isDashboard = payload === "#dashboard";
    if (isDashboard === s.dashboard) return [];
    return [
      store.merge({
        ...initial,
        dashboard: isDashboard,
        mode: s.mode === "fresh" ? "snapshot" : s.mode,
        descending: s.mode === "speedup",
        op: isDashboard ? "tick" : "edit",
        sortSize: isDashboard ? dashboards.largest : lists.largest,
      }),
    ];
  }
  if (id === "demo") {
    const step = s.step + 1;
    return [
      store.merge({
        step,
        demo: apply(s.demo, command(s.demo, String(payload), step)),
      }),
    ];
  }
  if (id === "mode") {
    const mode = payload as Mode;
    const tests = s.dashboard ? actions : mode === "fresh" ? fresh : keyed;
    return [
      store.merge({
        mode,
        op: Object.hasOwn(tests, s.op) ? s.op : "edit",
        descending: mode === "speedup",
      }),
    ];
  }
  if (id === "size") {
    const size = Number(event?.value);
    return [
      store.merge({
        size,
        sortSize: size || s.sortSize,
        ...(s.dashboard && { demo: dashboard(size || 24), step: 0 }),
      }),
    ];
  }
  if (id === "sort") {
    const { op, size } = payload as { op: string; size: number };
    const same = s.op === op && s.sortSize === size;
    return [
      store.merge({
        op,
        sortSize: size,
        descending: same ? !s.descending : s.mode === "speedup",
      }),
    ];
  }
  return [];
};

function factor(n: number) {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1000)
    return (
      Math.round(n).toLocaleString("en-US").replaceAll(",", "\u202f") + "×"
    );
  if (n < 0.1) return Number(n.toPrecision(2)) + "×";
  if (Math.abs(n - 0.95) < 0.005 || Math.abs(n - 1.05) < 0.005)
    return n.toFixed(3) + "×";
  return n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2) + "×";
}

export function select(s: State) {
  const speedup = s.mode === "speedup";
  const isFresh = s.mode === "fresh";
  const current = s.dashboard ? dashboards : lists;
  const tests = isFresh ? fresh : current.operations;
  const visible = current.sizes.filter(
    ({ size }) => !s.size || s.size === size,
  );
  const groups = Object.entries(tests).map(([op, label]) => ({ op, label }));
  const columns = groups.flatMap(({ op }) =>
    visible.map(({ size, label }, i) => ({
      id: op + size,
      label,
      first: !i,
      sort: { op, size },
      order:
        s.op === op && size === s.sortSize
          ? s.descending
            ? "descending"
            : "ascending"
          : null,
    })),
  );
  const sortBy = columns.findIndex((c) => c.order);
  const rows = (isFresh ? freshRows : current.rows).map((row) => {
    const cells = row.cells
      .filter((c) => !s.size || c.size === s.size)
      .map((cell, i) => {
        const { id, first } = columns[i];
        if ("fresh" in cell)
          return {
            id,
            first,
            value: cell.fresh,
            text: String(cell.fresh),
            hint: cell.fresh + " ms",
          };
        const { snapshot, targeted } = cell;
        const ratio = snapshot / targeted;
        const value = speedup
          ? ratio
          : s.mode === "snapshot"
            ? snapshot
            : targeted;
        return {
          id,
          first,
          value,
          text: speedup ? factor(ratio) : String(value),
          hint: snapshot + " ms → " + targeted + " ms · " + factor(ratio),
        };
      });
    return { name: row.name, version: row.version, cells };
  });
  const best = columns.map((_, i) =>
    Math.min(...rows.map((r) => r.cells[i].value)),
  );
  rows.sort(
    (a, b) =>
      (a.cells[sortBy].value - b.cells[sortBy].value) * (s.descending ? -1 : 1),
  );
  const machine = s.dashboard ? traffic : isFresh ? snapshots : results;
  return {
    gap: " ",
    browser: machine.browser,
    cpu: machine.cpu,
    platform: s.dashboard ? traffic.platform : results.platform,
    dashboard: s.dashboard,
    dashboardCurrent: s.dashboard ? "page" : null,
    listCurrent: s.dashboard ? null : "page",
    ranking: current.ranking,
    demo: s.demo,
    demoSize: s.demo.bars.length.toLocaleString("en-US"),
    warmups: traffic.warmups,
    rounds: traffic.rounds,
    updates: traffic.updates,
    dense: s.demo.bars.length > 96,
    all: !s.size,
    unit: s.dashboard ? "Bars" : "Rows",
    sortLabel: s.dashboard
      ? "Sort by this bar count"
      : "Sort by this row count",
    speedup,
    isFresh,
    snapshot: s.mode === "snapshot",
    modes: Object.entries(modes)
      .filter(([id]) => !s.dashboard || id !== "fresh")
      .map(([id, label]) => ({
        id,
        label,
        active: String(s.mode === id),
      })),
    groups,
    columns,
    span: visible.length,
    single: !!s.size,
    sizes: current.sizes.map((size) => ({
      ...size,
      selected: s.size === size.size,
    })),
    rows: rows.map((row) => ({
      ...row,
      cells: row.cells.map((c, i) => ({
        ...c,
        tone: speedup
          ? c.value >= 2
            ? "gain"
            : c.value > 1.05
              ? "faster"
              : c.value < 0.95
                ? "slower"
                : "near"
          : c.value === best[i]
            ? "best"
            : "",
      })),
    })),
  };
}
