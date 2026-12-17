import { DomPlugin } from "@pavlus/client/plugins/dom";
import helper from "../../../../framework/client/src/runtime/helpers.ts?raw";
import order from "../../../../framework/client/src/runtime/list-order.ts?raw";
import { json } from "../../shared/lab.ts";
import {
  diffSource,
  generated,
  type ListRun,
  type Row,
  runList,
  type Scenario,
  template,
  unit,
} from "../app/list.ts";
import page from "./lists.pavlus";
import { walkthrough } from "../../shared/walkthrough.ts";
import "./lists.css";

const format = (n: number) => n.toLocaleString("en-US");

// Verify the actual ranges in a detached DOM, including every row hidden
// by the overview. An identical text value alone cannot prove node reuse.
function verify({ prev, next, patches, view }: ListRun) {
  const host = document.createElement("div");
  const dom = new DomPlugin();
  const ctx = { getState: () => prev, dispatch() {}, dispatchEffect() {} };
  dom.mount(host, view, { ctx });
  const li = () => Array.from(host.querySelectorAll("li"));
  const original = new Map(li().map((node, i) => [prev.rows[i].id, node]));
  dom.update(host, patches);
  const nodes = li();
  const correct =
    nodes.length === next.rows.length &&
    nodes.every((node, i) => {
      const row = next.rows[i];
      return (
        node.textContent === row.name &&
        (!original.has(row.id) || original.get(row.id) === node)
      );
    });
  dom.unmount(host);

  return correct;
}

function diagram(run: ListRun) {
  const { prev, next, moves } = run;
  const old = new Map(prev.rows.map((r) => [r.id, r]));
  const ids = new Set(next.rows.map((r) => r.id));
  // Collapse the same middle keys in both columns, even after a rotation.
  const hidden = prev.rows.length > 8 ? prev.rows.length - 5 : 0;
  const compact = (rows: Row[]) => {
    if (!hidden) return rows;
    const visible = rows.filter(
      (r) => r.id <= 3 || r.id > prev.rows.length - 2,
    );
    visible.splice(visible.findIndex((r) => r.id === 3) + 1, 0, {
      id: 0,
      name: format(hidden) + " rows",
    });
    return visible;
  };
  const left = compact(prev.rows),
    right = compact(next.rows);
  const edited = new Set(
    right
      .filter((r) => old.has(r.id) && old.get(r.id)?.name !== r.name)
      .map((r) => r.id),
  );
  const kind = (id: number) =>
    !id
      ? "gap"
      : moves.has(id)
        ? "move"
        : edited.has(id)
          ? "edit"
          : !old.has(id) || !ids.has(id)
            ? "change"
            : "";

  const column = (rows: Row[]) =>
    rows.map((r) => ({ ...r, css: kind(r.id), changed: edited.has(r.id) }));
  const wires = left.flatMap((row, i) => {
    const j = right.findIndex((n) => row.id === n.id);
    if (j < 0 || !row.id) return [];
    const y = i * 54 + 23,
      z = j * 54 + 23;
    return [
      { id: row.id, css: kind(row.id), d: `M0 ${y} C52 ${y} 48 ${z} 100 ${z}` },
    ];
  });
  const height = Math.max(left.length, right.length) * 54;
  const positions = new Map(prev.rows.map((row, i) => [row.id, i]));
  const moved = [...moves][0],
    changed = [...edited][0];
  const added = right.find((r) => r.id && !old.has(r.id)),
    deleted = left.find((r) => r.id && !ids.has(r.id));

  // Label the operations with the same keys as the picture. The Patches
  // tab shows the compiler's full marker and node IDs.
  function placement(id: number) {
    const neighbor = next.rows[next.rows.findIndex((r) => r.id === id) + 1];
    return "#" + id + (neighbor ? " before #" + neighbor.id : " at the end");
  }

  const keys = {
    move: moved ? placement(moved) : "",
    insert: added ? placement(added.id) : "",
    remove: deleted ? "#" + deleted.id : "",
    text: changed ? "#" + changed : "",
  };
  return {
    left: column(left),
    right: column(right),
    previous: format(prev.rows.length),
    next: format(next.rows.length),
    wires,
    box: "0 0 100 " + height,
    style: "height:" + height + "px",
    positions: right.map(({ id }) => ({
      id,
      moved: moves.has(id),
      value: id ? (positions.get(id) ?? "new") : "…",
    })),
    moved,
    changed,
    changeKey: (moved ? " #" : "#") + changed,
    added: added?.id,
    deleted: deleted?.id,
    oldName: old.get(changed)?.name,
    unchanged: !moved && !changed && !added && !deleted,
    patches: run.patches.map((p, i) => ({
      i,
      op: p.op,
      detail:
        p.op === "text"
          ? `${keys.text} → "${p.text}"`
          : p.op === "move" || p.op === "insert" || p.op === "remove"
            ? keys[p.op]
            : "",
    })),
  };
}
const Tab = {
  Template: 0,
  Ast: 1,
  Render: 2,
  Diff: 3,
  Runtime: 4,
  Patches: 5,
} as const;
type Tab = (typeof Tab)[keyof typeof Tab];
type Phase = { title: string; description: string; tab: Tab; focus?: RegExp };
function steps(run: ListRun): Phase[] {
  const { stats, moves, patches } = run;
  const result: Phase[] = [
    {
      title: "Read the template",
      description:
        "The loop uses row.id as a stable key. Follow a key across both arrays to see what changed.",
      tab: Tab.Template,
      focus: /for row/,
    },
    {
      title: "Parse the loop",
      description: `The parser records a for node with row.id as its key. The dependency analysis finds one external input, ${unit.nodes.get(unit.roots[0])!.reads.join(", ")}.`,
      tab: Tab.Ast,
      focus: /"key"|"item"|"of"/,
    },
    {
      title: "Render the initial rows",
      description:
        "The compiler emits an opening and closing marker for each key. Together they identify the entire range that can move or disappear.",
      tab: Tab.Render,
      focus: /marker|rowSuffix/,
    },
    {
      title: "Check the array reference",
      description: stats.keys
        ? "The array changed. Its individual row objects can still be shared."
        : "The array reference is unchanged. The guard skips the entire list, including the key scan.",
      tab: Tab.Diff,
      focus: /prev\.rows !==/,
    },
  ];
  if (stats.keys)
    result.push(
      {
        title: "Match stable keys",
        description: `The two arrays supply ${format(stats.keys)} keys. ${format(stats.matched)} rows have a previous version, even if their position changed.`,
        tab: Tab.Diff,
        focus: /Keys = .*map/,
      },
      {
        title: "Plan the order",
        description: moves.size
          ? `Keep a longest increasing subsequence of old positions. Only #${[...moves][0]} needs a move.`
          : "Retained keys are already in order. Inserts and deletes need no moves.",
        tab: Tab.Runtime,
        focus: /const keep = stationaryRows|ops\.move/,
      },
      {
        title: "Compare the rows",
        description: `Shared references skip ${format(stats.shared)} text bindings. The generated function compares ${format(stats.compared)} ${stats.compared === 1 ? "pair" : "pairs"} of names.`,
        tab: Tab.Diff,
        focus: /prevRow !== nextRow|prevText !==/,
      },
    );
  result.push({
    title: "Apply the patches",
    description: patches.length
      ? `${patches.map((p) => p.op).join(" → ")}. The DOM plugin applies the patches. The check verifies text and node identity for every row.`
      : "There are no DOM writes. Every row still displays the correct text.",
    tab: Tab.Patches,
    focus: /"op"/,
  });
  return result;
}

const sources = [
  template,
  json(unit.ast),
  generated
    .slice(
      generated.indexOf("function render("),
      generated.indexOf("function diff("),
    )
    .trim(),
  diffSource,
  order +
    "\n" +
    helper
      .slice(
        helper.indexOf("function indexKeys"),
        helper.indexOf("export { childEnv"),
      )
      .trim(),
];

type Config = { scenario: Scenario; size: number; clone: boolean };
function experiment(config: Config) {
  const { size, scenario, clone } = config;
  const run = runList(size, scenario, clone);
  const { stats, patches } = run;
  const metrics = [
    { label: "Keys read", value: format(stats.keys) },
    { label: "Shared rows", value: format(stats.shared) },
    { label: "Names compared", value: format(stats.compared) },
    { label: "Patches", value: format(patches.length) },
  ];
  return {
    config,
    ...diagram(run),
    metrics,
    steps: steps(run),
    sources: [...sources, json(patches)],
    verified: verify(run),
    hasKeys: stats.keys > 0,
    cost: !stats.keys
      ? "Constant time."
      : run.moves.size
        ? "Reorder · O(n log n) worst case."
        : "Ordered keys · O(n).",
    detail: !stats.keys
      ? "Reusing the array skips this loop. In-place edits could go unnoticed."
      : clone
        ? "Copying every object forces a name comparison for every retained row."
        : "Keep unchanged objects when copying the array. Try “Copy all rows” to see the extra comparisons.",
  };
}

walkthrough({
  template: page,
  initial: { size: 1000, scenario: "both", clone: false } as Config,
  run: experiment,
  tabs: ["Template", "AST", "render()", "diff()", "Runtime", "Patches"],
  configure({ id, event }, config) {
    if (id === "scenario")
      return { ...config, scenario: event!.value as Scenario };
    if (id === "size") return { ...config, size: Number(event!.value) };
    if (id === "clone") return { ...config, clone: !!event!.checked };
  },
  display(demo, step) {
    return {
      ...demo,
      phase:
        demo.steps[step].tab === Tab.Runtime
          ? "order"
          : step === 6
            ? "compare"
            : "",
      wrong: !demo.verified,
      status: demo.verified ? "✓ DOM verified" : "DOM mismatch",
      empty: !demo.patches.length,
    };
  },
  code({ steps, sources }, tab, step) {
    const active = steps[step];
    const focus =
      active.tab === tab
        ? active.focus
        : steps.find((s) => s.tab === tab)?.focus;
    return { code: [sources[tab], focus] };
  },
});
