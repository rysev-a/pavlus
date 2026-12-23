import { g, path, rect, root, text, title } from "@pavlus/client/plugins/svg/h";
import type { SvgNode } from "@pavlus/client/plugins/svg";
import {
  causeIndex,
  clip,
  eventKey,
  messageKey,
  type Frame,
  type Recording,
  type CauseIndex,
  type CauseNode,
} from "./recording.ts";

export type Perspective = "all" | "why" | "next";
export function selectedCause(f?: Frame, input = false) {
  if (!f) return "";
  if (input && f.step.input) return eventKey(f.step);
  return f.index === undefined
    ? messageKey(f.step)
    : f.step.effects[f.index].uid;
}

export type Isolation = {
  anchor: string;
  end: string;
  /** Keep the existing Causes / What next? layout while inspecting a path. */
  viewKey?: string;
  /** Field whose write selected this effect. Independent of event ancestry. */
  field?: string[];
};

// Pick one complete continuation. At equal depth prefer recording order.
// A registration explains an earlier input, but doesn't trigger the next click.
export function isolate(
  index: CauseIndex,
  anchor: string,
  start = anchor,
): Isolation {
  let end = start,
    depth = 0;
  const seen = new Set<string>();
  const pending = [{ key: start, distance: 0 }];
  while (pending.length) {
    const { key, distance } = pending.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    if (distance > depth) {
      end = key;
      depth = distance;
    }
    const children = index.children.get(key) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      const child = index.nodes.get(children[i]);
      if (child && !child.registration)
        pending.push({ key: child.key, distance: distance + 1 });
    }
  }
  return { anchor, end };
}

// Preserve the original input cards and listener links back to the earliest
// recorded cause. The inspector can move anywhere on this line independently.
export function flowLine(
  index: CauseIndex,
  { anchor, end }: Isolation,
): CauseIndex {
  let downstream: Set<string> | undefined;
  const nodes = new Map<string, CauseNode>();
  const children = new Map<string, string[]>();
  let node = index.nodes.get(end);
  while (node && !nodes.has(node.key)) {
    nodes.set(node.key, node);
    const parent: string | undefined =
      node.parents?.length && node.key !== anchor
        ? ([node.parent, ...node.parents].find(
            (p) => p && (downstream ??= branch(index, anchor, "next")).has(p),
          ) ?? node.parent)
        : node.parent;
    if (!parent || nodes.has(parent)) break;
    children.set(parent, [node.key]);
    node = index.nodes.get(parent);
  }
  return { nodes, children };
}

// Iterative walks tolerate long traces and broken links at the replay boundary.
export function branch(
  { nodes, children }: CauseIndex,
  key: string,
  mode: Perspective,
) {
  if (mode === "all") return new Set(nodes.keys());
  const keys = new Set<string>();
  const pending = [key];
  while (pending.length) {
    const id = pending.pop()!;
    const node = nodes.get(id);
    if (!node || keys.has(id)) continue;
    keys.add(id);
    if (mode === "why") {
      if (node.parent) pending.push(node.parent);
      if (node.parents) pending.push(...node.parents);
    } else for (const child of children.get(id) ?? []) pending.push(child);
  }
  return keys;
}

const colors = {
  Message: "var(--blue)",
  Effect: "var(--wire-green)",
  Input: "var(--wire-store)",
  Direct: "var(--weak)",
};
const width = 164,
  height = 60,
  dx = 208,
  dy = 80;
type Placed = { node: CauseNode; x: number; y: number };

export function causality(
  record: Recording | undefined,
  key: string,
  mode: Perspective,
  isolated?: Isolation,
) {
  if (!record) return root({ width: 1, height: 1 });
  const index = causeIndex(record);
  // Isolation changes emphasis only. Place the same cards in the same lanes.
  const visible = branch(index, isolated?.viewKey ?? key, mode);
  const line = isolated && flowLine(index, isolated).nodes;
  const placed = new Map<string, Placed>();
  // Lay a join out once, one column beyond its last dependency.
  const layoutParent = new Map<string, string>();
  const columns = new Map<string, number>();
  for (const n of index.nodes.values()) {
    if (!visible.has(n.key)) continue;
    for (const dep of [n.parent, ...(n.parents ?? [])]) {
      if (!dep || !visible.has(dep)) continue;
      if (!layoutParent.has(n.key)) layoutParent.set(n.key, dep);
      columns.set(
        n.key,
        Math.max(columns.get(n.key) ?? 0, (columns.get(dep) ?? 0) + 1),
      );
    }
  }
  const roots = [...index.nodes.values()].filter(
    (n) => visible.has(n.key) && !layoutParent.has(n.key),
  );
  // Start a new lane at each fork. Keep the first child on its parent's lane.
  let lane = -1,
    maxX = 0;
  const stack = roots.reverse().map((node) => ({ node, x: 12, first: false }));
  while (stack.length) {
    const { node, x, first } = stack.pop()!;
    if (placed.has(node.key)) continue;
    if (!first) lane++;
    placed.set(node.key, { node, x, y: 12 + lane * dy });
    maxX = Math.max(maxX, x);
    const children = (index.children.get(node.key) ?? []).filter(
      (k) => layoutParent.get(k) === node.key,
    );
    for (let i = children.length - 1; i >= 0; i--)
      stack.push({
        node: index.nodes.get(children[i])!,
        x: Math.max(x + dx, 12 + dx * (columns.get(children[i]) ?? 0)),
        first: i === 0,
      });
  }

  // A single chain reads across the dock in alternating rows, so the
  // triggering event and its final reply can be inspected together.
  if (
    mode === "why" &&
    placed.size > 4 &&
    ![...placed.values()].some((p) => p.node.parents?.length)
  ) {
    const columns = Math.max(3, Math.ceil(Math.sqrt(placed.size)));
    let i = 0;
    for (const point of placed.values()) {
      lane = Math.floor(i / columns);
      const column = i++ % columns;
      point.x = 12 + dx * (lane % 2 ? columns - 1 - column : column);
      point.y = 12 + dy * lane;
    }
    maxX = 12 + dx * (columns - 1);
  }
  const links: SvgNode[] = [],
    highlightedLinks: SvgNode[] = [],
    cards: SvgNode[] = [];
  for (const { node, x, y } of placed.values()) {
    const { step, effect } = node;
    const active = node.key === key;
    const highlighted = line?.has(node.key);
    const emphasis = !line ? "" : highlighted ? " on-flow" : " off-flow";
    const paths = highlighted ? (index.children.get(node.key)?.length ?? 0) : 0;
    const badge = [
      paths > 1 ? paths + " paths" : "",
      step.direct ? "" : "#" + step.seq,
    ]
      .filter(Boolean)
      .join(" · ");
    const color = colors[node.kind];
    for (const dep of [node.parent, ...(node.parents ?? [])]) {
      const parent = dep && placed.get(dep);
      if (parent) {
        const start = parent.x + width,
          mid = start + 20,
          a = parent.y + height / 2,
          b = y + height / 2;
        const selectedEdge = highlighted && line?.has(parent.node.key);
        const stroke = node.registration
          ? colors.Input
          : selectedEdge || (!line && (active || parent.node.key === key))
            ? "var(--blue)"
            : "var(--wire-muted)";
        const down = parent.x === x,
          reverse = parent.x > x;
        const endX = down ? x + width / 2 : reverse ? x + width : x;
        const endY = down ? y : b;
        const angle = down ? 90 : reverse ? 180 : 0;
        const d = down
          ? `M${endX} ${parent.y + height}V${y}`
          : reverse
            ? `M${parent.x} ${a}H${endX}`
            : b < a
              ? `M${start} ${a}H${x - 20}Q${x - 12} ${a} ${x - 12} ${a - 8}V${b + 8}Q${x - 12} ${b} ${x - 4} ${b}H${x}`
              : a === b
                ? `M${start} ${a}H${x}`
                : `M${start} ${a}H${mid - 8}Q${mid} ${a} ${mid} ${a + 8}V${b - 8}Q${mid} ${b} ${mid + 8} ${b}H${x}`;
        // Draw the selected path above shared segments at busy forks.
        (selectedEdge ? highlightedLinks : links).push(
          g(
            {
              key: "edge:" + node.key + ":" + dep,
              class:
                (node.registration ? "registration" : "cause-edge") +
                (line && !selectedEdge ? " off-flow" : emphasis),
            },
            title({}, node.registration ? "Registered by" : "Triggered by"),
            path({
              d,
              stroke,
              fill: "none",
              "stroke-width": 1.8,
              "stroke-dasharray": node.registration ? "4 3" : undefined,
            }),
            path({
              d: "M0 0l-7 -4v8Z",
              transform: `translate(${endX} ${endY}) rotate(${angle})`,
              fill: stroke,
            }),
          ),
        );
      }
    }
    const missing = node.parent && !index.nodes.has(node.parent);
    const sub = missing
      ? "Earlier than recording"
      : step.runtime
        ? [
            step.runtime,
            effect?.summary ?? step.note?.replace(/^Tab \d+ · /, ""),
          ]
            .filter(Boolean)
            .join(" · ")
        : node.kind === "Input"
          ? step.input?.label || "External input"
          : effect
            ? (effect.scope || "root") +
              (effect.wait !== undefined ? ` · ${effect.wait} ms` : "")
            : step.direct
              ? "Plugin call"
              : step.comps?.at(-1) || "root";
    cards.push(
      g(
        {
          class: "cause-node" + (active ? " current" : "") + emphasis,
          "data-runtime": step.runtime,
          key: node.key,
          role: "button",
          tabindex: 0,
          "aria-label":
            node.kind +
            " " +
            node.title +
            (step.runtime ? " · " + step.runtime : ""),
          cursor: "pointer",
          on: { click: { id: "causeNode", payload: { path: node.key } } },
        },
        title({}, node.title + " · " + sub),
        rect({
          x,
          y,
          width,
          height,
          rx: 8,
          fill: active ? "var(--tint)" : "var(--wire-surface)",
          stroke: active ? color : "var(--wire-border)",
          "stroke-width": active ? 2.3 : 1.2,
        }),
        rect({
          x: x + 11,
          y: y + 10,
          width: 7,
          height: 7,
          rx: node.kind === "Effect" ? 1 : 4,
          fill: color,
        }),
        text(
          {
            x: x + 23,
            y: y + 17,
            "font-size": 11,
            "font-weight": 600,
            fill: color,
          },
          node.kind,
        ),
        text(
          {
            x: x + width - 10,
            y: y + 17,
            "text-anchor": "end",
            "font-size": 10,
            fill: paths > 1 ? "var(--blue)" : "var(--weak)",
          },
          badge,
        ),
        text(
          {
            x: x + 11,
            y: y + 35,
            "font-size": 12,
            "font-weight": 650,
            fill: "var(--ink)",
          },
          clip(node.title, 19),
        ),
        text(
          {
            x: x + 11,
            y: y + 50,
            "font-size": 11,
            fill:
              step.runtime === "PostgreSQL"
                ? colors.Input
                : step.runtime === "Node.js"
                  ? colors.Effect
                  : step.runtime
                    ? colors.Message
                    : "var(--weak)",
          },
          clip(sub, 23),
        ),
      ),
    );
  }
  const w = maxX + width + 12,
    h = Math.max(1, lane * dy + height + 24);
  return root(
    {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      role: "group",
      "aria-label": "Message causality",
    },
    ...links,
    ...highlightedLinks,
    ...cards,
  );
}
