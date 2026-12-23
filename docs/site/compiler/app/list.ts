import type { View } from "@pavlus/client";
import * as runtime from "@pavlus/client/runtime";
import { evaluate } from "./run.ts";
import { unitOf } from "./unit.ts";

export const template = `ul
  for row in rows key row.id
    li {row.name}`;
export const unit = unitOf(0, "rows.pavlus", template);
export const generated = unit.code.map((l) => l.text).join("\n");
export const diffSource = generated.slice(generated.indexOf("function diff("));
export type Scenario =
  | "move"
  | "edit"
  | "both"
  | "sameRow"
  | "insert"
  | "remove"
  | "unchanged";
export type Row = { id: number; name: string };
type State = { rows: Row[] };

function change(rows: Row[], scenario: Scenario): Row[] {
  if (scenario === "unchanged") return rows;
  const next = rows.slice();
  if (scenario === "remove") next.splice(1, 1);
  if (scenario === "insert")
    next.splice(1, 0, { id: rows.length + 1, name: "Zoe" });
  if (["both", "move", "sameRow"].includes(scenario)) next.unshift(next.pop()!);
  if (["both", "edit", "sameRow"].includes(scenario)) {
    const index = scenario === "both" ? 2 : scenario === "sameRow" ? 0 : 1;
    next[index] = { ...next[index], name: "Mira" };
  }
  return next;
}

// The detailed tour logs a snapshot for each call. At 10,000 rows that
// would dwarf the algorithm, so keep only counters and structural changes.
export function runList(size: number, scenario: Scenario, clone: boolean) {
  const names = ["Ada", "Ben", "Cleo", "Dani", "Eli", "Finn"];
  const rows = Array.from({ length: size }, (_, i) => ({
    id: i + 1,
    name: names[i % names.length],
  }));
  const result = change(rows, scenario);
  const prev = { rows },
    next = { rows: clone ? result.map((row) => ({ ...row })) : result };
  const stats = { keys: 0, matched: 0, shared: 0, compared: 0 };
  const moves = new Set<number>();
  // This template has one text binding. A comparison reads both sides
  // through toText. A newly inserted row reads only the new side.
  let reads = 0;
  function toText(value: unknown) {
    reads++;
    return runtime.toText(value);
  }
  const diffKeyedList: typeof runtime.diffKeyedList = (
    before,
    after,
    start,
    end,
    ops,
    line,
  ) => {
    stats.keys = before.length + after.length;
    runtime.diffKeyedList(
      before,
      after,
      start,
      end,
      {
        ...ops,
        move(key, anchor, source, before) {
          moves.add(Number(key));
          ops.move(key, anchor, source, before);
        },
        common(p, n) {
          stats.matched++;
          if (rows[p] === next.rows[n]) stats.shared++;
          const beforeReads = reads;
          ops.common(p, n);
          if (reads > beforeReads) stats.compared++;
        },
      },
      line,
    );
  };
  const helpers = { ...runtime, diffKeyedList, toText };
  const view: View<State> = evaluate(
    Object.keys(helpers),
    generated + "\nreturn {render,diff,meta}",
  )(...Object.values(helpers));

  const patches = view.diff(prev, next);
  return { prev, next, stats, moves, patches, view };
}
export type ListRun = ReturnType<typeof runList>;
