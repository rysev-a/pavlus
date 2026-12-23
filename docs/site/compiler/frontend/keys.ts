import { json } from "../../shared/lab.ts";
import {
  board,
  card,
  type Example,
  example,
  label,
  type Scenario,
} from "../app/keys.ts";
import type { Order, Place } from "../app/position.ts";
import ranges from "../app/ranges.ts?raw";
import { trace } from "./key-trace.ts";
import template from "./keys.pavlus";
import { walkthrough } from "../../shared/walkthrough.ts";
import "./keys.css";

const path = (at: Place) => `[${at.join(", ")}]`;
const number = (n: number) => n.toLocaleString("en-US");
const templates = [board, card, label]
  .map(
    ({ template }, i) =>
      `// ${["Board", "Card", "Label"][i]}.pavlus\n${template}`,
  )
  .join("\n\n");

function describe(order: Order) {
  switch (order.op) {
    case "move":
      return `${order.count} nodes  ${path(order.from)} → ${path(order.at)}`;
    case "text":
      return `${path(order.at)} ← "${order.text}"`;
    case "insert":
      return `${order.nodes.length} node at ${path(order.at)}`;
    case "remove":
      return `${order.count} node at ${path(order.at)}`;
  }
}

type Slot = Example["before"][number];
function span({ start, width }: Slot) {
  return width === 1 ? `[${start}]` : `[${start}–${start + width - 1}]`;
}

// Keep both sides of each visible key, even when it travels thousands of rows.
function compact(rows: Slot[], total: number) {
  const visible: (Slot | number)[] = [];
  for (const row of rows) {
    if (total <= 4 || row.item.id <= 2 || row.item.id >= total)
      visible.push(row);
    else {
      const last = visible.at(-1);
      if (typeof last === "number") visible[visible.length - 1] = last + 1;
      else visible.push(1);
    }
  }
  return visible;
}

function rangesFor(plan: Example, structuralKey: number) {
  const total = plan.before.length;
  const left = compact(plan.before, total);
  const right = compact(plan.after, total);
  const changedKey = plan.edited.id;
  const column = (rows: typeof left, side: string) =>
    rows.map((row, i) => {
      const grid = `grid-row:${i + 1}`;
      if (typeof row === "number")
        return {
          key: side + "gap" + i,
          grid,
          css: side + " omitted",
          gap: number(row) + " rows",
        };
      const { item } = row;
      const css =
        side +
        (item.id === structuralKey ? " structural" : "") +
        (item.id === changedKey ? " edited" : "");
      return {
        key: side + item.id,
        grid,
        css,
        id: item.id,
        name: item.name,
        span: span(row),
      };
    });
  const curves = left
    .flatMap((row, i) => {
      if (typeof row === "number") return [];
      const j = right.findIndex(
        (other) => typeof other !== "number" && other.item.id === row.item.id,
      );
      if (j === -1) return [];
      const y = 50 + i * 100,
        z = 50 + j * 100;
      const priority =
        row.item.id === structuralKey ? 2 : row.item.id === changedKey ? 1 : 0;
      return [
        {
          priority,
          id: row.item.id,
          css: "wire" + priority,
          d: `M0 ${y} C45 ${y} 55 ${z} 100 ${z}`,
        },
      ];
    })
    .sort((a, b) => a.priority - b.priority);
  const length = Math.max(left.length, right.length);

  return {
    slots: [...column(left, "left"), ...column(right, "right")],
    curves,
    grid: "--rows:" + length,
    box: "0 0 100 " + length * 100,
  };
}

type Config = { scenario: Scenario; count: number };
function run(config: Config) {
  const { scenario, count } = config;
  const plan = example(scenario, count);
  const { before, after, original, edited, local, parent, orders } = plan;
  const { kept, frames } = trace(plan);
  const old = before.find((r) => r.item === original)!;
  const current = after.find((r) => r.item === edited)!;
  const change = {
    move: "Move the last card to the front. Its article and small element travel together in a single move.",
    other:
      "Move both nodes of the last card to the front. Ben stays in order but shifts two positions to the right.",
    grow: "Ada gains a small element. Her card grows from one node to two, shifting Ben one place to the right.",
    insert:
      "Insert Eli before Ada. Every existing card shifts one place to the right.",
    remove:
      "Remove Ada’s article. Ben becomes the first card, immediately after the heading.",
  }[scenario];
  const steps = [
    {
      title: "Read the three templates",
      description:
        "Board matches cards by row.id. Each Card renders an article with a Label inside, plus an optional detail beside the article.",
      tab: 0,
      focus: /for row|\+Card|\+Label/,
    },
    {
      title: "Count each row’s DOM nodes",
      description: `The heading takes index 0. Card.size counts one node for an article and one more for a detail. Key ${original.id} starts at ${span(old)}.`,
      tab: 2,
      focus: /function size|return state.item/,
    },
    {
      title: "Update the structure",
      description: change,
      tab: 4,
      focus:
        orders[0].op === "move"
          ? /op: "move"/
          : orders[0].op === "remove"
            ? /op: "remove"/
            : scenario === "grow"
              ? /row\.diff/
              : /op: "insert", at: \[start/,
    },
    {
      title: "Label writes a local patch",
      description: `Label only sees the name change from ${original.name} to ${edited.name}. Its text is child 0 of strong, the first root of Label.`,
      tab: 1,
      focus: /patches.push/,
    },
    {
      title: "Card places Label inside article",
      description:
        "Card adds the article level. Label begins at child 0 inside it. The call to appendAt translates the local path into Card’s coordinates.",
      tab: 2,
      focus: /appendAt/,
    },
    {
      title: "Board uses the new position",
      description: `Key ${edited.id} now starts at child ${current.start} of main. The loop offsets the Card path by earlier rows, then Board accounts for the heading.`,
      tab: 3,
      focus: /appendAt\(patches, \[0, 1\]/,
    },
    {
      title: "Update the original text node",
      description: `Following ${path(orders[1].at)} reaches the same Text object. All ${number(kept)} surviving cards kept their nodes. The resulting DOM matches a fresh render.`,
      tab: 5,
      focus: /"op": "text"/,
    },
  ];

  const structuralKey =
    scenario === "insert" ? count + 1 : orders[0].op === "move" ? count : 1;
  return {
    config,
    steps,
    frames,
    kept: number(kept),
    ...rangesFor(plan, structuralKey),
    sources: [
      templates,
      label.code,
      card.code,
      board.code,
      ranges,
      json(orders),
    ],
    levels: [local[0], parent[0], orders[1]].map((patch, i) => ({
      name: ["Label", "Card", "Board"][i],
      path: path(patch.at),
      step: i + 3,
    })),
    operations: orders.map((order, i) => ({
      op: order.op,
      detail: describe(order),
      step: i === 0 ? 2 : 6,
    })),
  };
}

walkthrough({
  template,
  initial: { scenario: "move", count: 4 } as Config,
  run,
  tabs: ["Templates", "Label", "Card", "Board", "Ranges", "Orders"],
  configure({ id, event }, config) {
    if (id === "scenario")
      return { ...config, scenario: event!.value as Scenario };
    if (id === "size") return { ...config, count: Number(event!.value) };
  },
  display(demo, step) {
    const stage = step < 2 ? 0 : step < 6 ? 1 : 2;
    return {
      ...demo,
      aligned: stage >= 1,
      written: stage === 2,
      live: `<strong>${demo.frames[stage]}</strong>`,
      levels: demo.levels.map((row) => ({
        ...row,
        active: String(row.step === step),
      })),
      operations: demo.operations.map((row) => ({
        ...row,
        active: String(row.step === step),
      })),
    };
  },
  code(demo, tab, step) {
    const active = demo.steps[step];
    return {
      code: [demo.sources[tab], active.tab === tab ? active.focus : undefined],
    };
  },
});
