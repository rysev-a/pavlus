import {
  circle,
  g,
  path,
  rect,
  root,
  text,
  title,
} from "@pavlus/client/plugins/svg/h";
import type { SvgNode } from "@pavlus/client/plugins/svg";
import { clip, type Frame, type Recording } from "./recording.ts";

const glyphs: Record<string, string> = {
  app: "M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  module: "M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10",
  dom: "M3 4h18v13H3z M9 21h6m-3-4v4 M3 8h18",
  http: "M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0 M2 12h20 M12 2c5 5 5 15 0 20-5-5-5-15 0-20",
  store: "M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5 M4 12c0 4 16 4 16 0",
  time: "M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0 M12 6v6l4 2",
  plugin: "M8 3v6m8-6v6M5 9h14v2a7 7 0 0 1-14 0zM12 18v4",
};
const blue = "#2958df",
  teal = "#07886c",
  gray = "#a6b6ce",
  ink = "#172a48";
const colors: Record<string, string> = {
  dom: "#087f79",
  http: "#2563dd",
  store: "#8450d4",
  time: "#c75712",
};
export const pluginName = (id: string) =>
  ["http", "dom", "ws", "svg"].includes(id)
    ? id.toUpperCase()
    : id.charAt(0).toUpperCase() + id.slice(1);
const parentOf = (p: string) => p.split(".").slice(0, -1).join(".");
export function display(r: Recording, p: string) {
  if (!p) return r.info.name;
  const parent = parentOf(p);
  const key = p.split(".").at(-1)!;
  return r.info.eachGroups?.includes(parent)
    ? (r.info.tags?.[parent] ?? pluginName(parent.split(".").at(-1)!)) +
        " " +
        key
    : r.info.tags?.[p] || pluginName(key);
}
type Point = { x: number; y: number };
const label = (
  x: number,
  y: number,
  s: string,
  size: number,
  color = ink,
  weight = 600,
) => text({ x, y, "font-size": size, fill: color, "font-weight": weight }, s);
const icon = (x: number, y: number, name: string, color: string) =>
  path({
    d: glyphs[name] ?? glyphs.plugin,
    transform: `translate(${x} ${y}) scale(.83)`,
    fill: "none",
    stroke: color,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": 1.9,
  });
function action(id: string, payload: string) {
  return {
    role: "button",
    tabindex: 0,
    cursor: "pointer",
    on: { click: { id, payload: { path: payload } } },
  };
}
export function graph(
  r: Recording | undefined,
  f: Frame | undefined,
  selected: string | null,
  folded: string[],
) {
  if (!r) return root({ width: 1, height: 1 });
  const groups = new Set(r.info.eachGroups ?? []);
  const route = f?.step.comps ?? [];
  const wanted = new Set(["", ...r.info.components, ...route]);
  const parent = (p: string) =>
    groups.has(parentOf(p)) ? parentOf(parentOf(p)) : parentOf(p);
  const levels = new Map<number, string[]>();
  const children = new Map<string, string[]>();
  for (const p of wanted) {
    if (!p || groups.has(p)) continue;
    const key = wanted.has(parent(p)) ? parent(p) : "";
    const list = children.get(key) ?? [];
    list.push(p);
    children.set(key, list);
  }
  function visit(p: string, depth: number) {
    const row = levels.get(depth) ?? [];
    row.push(p);
    levels.set(depth, row);
    if (!folded.includes(p))
      for (const c of children.get(p) ?? []) visit(c, depth + 1);
  }
  visit("", 0);
  const plugins = [
    ...new Set([
      ...r.info.plugins,
      ...(f?.step.effects.map((e) => e.plugin) ?? []),
      ...(f?.step.from ? [f.step.from] : []),
    ]),
  ];
  const cols = Math.max(1, ...Array.from(levels.values(), (a) => a.length));
  const width = Math.max(544, cols * 182 + 72, plugins.length * 143 + 94);
  const bottom = levels.size * 123 + 58;
  const height = bottom + (plugins.length ? 99 : 0);
  const positions = new Map<string, Point>();
  for (const [depth, row] of levels) {
    row.forEach((p, i) =>
      positions.set(p, {
        x:
          width / 2 + (i - (row.length - 1) / 2) * (row.length < 3 ? 214 : 182),
        y: 58 + depth * 123,
      }),
    );
  }
  const lines: SvgNode[] = [],
    nodes: SvgNode[] = [];
  const bubble = f?.phase === "Bubble";
  const accent = bubble || f?.phase === "Plugin" ? teal : blue;
  let animated = false;
  const wire = (
    d: string,
    to: Point,
    angle: number,
    hot: boolean,
    active: boolean,
    color = accent,
  ) => {
    const stroke = hot ? color : gray;
    lines.push(
      path({
        d,
        stroke,
        "stroke-width": hot ? 2.3 : 1.55,
        fill: "none",
        id: active && !animated ? "motionPath" : undefined,
      }),
    );
    if (active) animated = true;
    lines.push(
      path({
        d: "M0 0 -8 -4V4Z",
        fill: stroke,
        transform: `translate(${to.x} ${to.y}) rotate(${angle})`,
      }),
    );
  };
  const top = positions.get("")!;
  const activePlugin =
    f?.index !== undefined ? f.step.effects[f.index] : undefined;
  const current = f?.path ?? "";
  for (const [p, { x, y }] of positions) {
    const up = positions.get(parent(p)) ?? top;
    const visited = route.includes(p);
    const active =
      selected !== null
        ? selected === p
        : f && current === p && f.phase !== "Plugin";
    const incoming = f?.step.visits?.find(
      (v) => v.path === p && v.kind === "in",
    );
    const outgoing = f?.step.visits?.find(
      (v) => v.path === p && v.kind === "out",
    );
    const local = incoming?.kind === "in" ? incoming.message.id : "";
    const result = outgoing?.kind === "out" ? outgoing.effects[0] : undefined;
    const txt = bubble && result ? result.plugin + "." + result.type : local;
    const kids = children.get(p)?.length ?? 0;
    if (p) {
      const a = { x: up.x, y: up.y + 32 },
        b = { x, y: y - 32 };
      const [from, to] = bubble ? [b, a] : [a, b];
      const mid = (from.y + to.y) / 2;
      const d = `M${from.x} ${from.y}C${from.x} ${mid + 14 * (bubble ? -1 : 1)} ${to.x} ${mid - 14 * (bubble ? -1 : 1)} ${to.x} ${to.y}`;
      const isEdge =
        f?.phase === "Capture"
          ? current === p
          : bubble &&
            f?.path === parent(p) &&
            visited &&
            outgoing?.kind === "out" &&
            outgoing.effects.length;
      wire(d, to, bubble ? -90 : 90, visited, !!isEdge);
    }
    const stroke = active ? accent : visited ? "#9fb6f6" : "#cdd8e9";
    nodes.push(
      g(
        { key: "node:" + p, class: "node", ...action("node", p) },
        title({}, p || r.info.name),
        active &&
          rect({
            x: x - 89,
            y: y - 37,
            width: 178,
            height: 74,
            rx: 16,
            fill: accent,
            opacity: 0.11,
          }),
        rect({
          x: x - 84,
          y: y - 30,
          width: 168,
          height: 64,
          rx: 11,
          fill: "#162647",
          opacity: 0.055,
        }),
        rect({
          x: x - 84,
          y: y - 32,
          width: 168,
          height: 64,
          rx: 11,
          fill: active ? (bubble ? "#f1fffb" : "#f2f6ff") : "#fff",
          stroke,
          "stroke-width": active ? 2 : 1.35,
        }),
        rect({
          x: x - 71,
          y: y - 16,
          width: 32,
          height: 32,
          rx: 8,
          fill: visited ? "#e8efff" : "#eff3f9",
        }),
        icon(x - 65, y - 10, p ? "module" : "app", visited ? blue : "#71829e"),
        label(x - 29, y - 4, clip(display(r, p), 14), 14.5, ink, 700),
        label(
          x - 29,
          y + 14,
          clip(txt || (p ? "Component" : "Application"), 18),
          11.5,
          visited ? accent : "#667895",
          500,
        ),
        active && circle({ cx: x + 71, cy: y - 19, r: 3.5, fill: accent }),
      ),
    );
    if (kids)
      nodes.push(
        g(
          { key: "fold:" + p, ...action("foldNode", p) },
          title({}, folded.includes(p) ? "Expand" : "Collapse"),
          circle({ cx: x, cy: y + 31, r: 9, fill: "white", stroke: "#b3c5e0" }),
          path({
            d:
              `M${x - 4} ${y + 31}h8` +
              (folded.includes(p) ? ` M${x} ${y + 27}v8` : ""),
            stroke: blue,
            "stroke-width": 1.5,
          }),
        ),
      );
  }
  if (plugins.length) {
    const total = plugins.length * 143 + 16;
    const x0 = width / 2 - total / 2;
    lines.push(
      rect({
        x: x0,
        y: bottom - 36,
        width: total,
        height: 108,
        rx: 14,
        fill: "#f1f5fc",
        stroke: "#c9d6ec",
        "stroke-dasharray": "5 4",
      }),
    );
    nodes.push(label(x0 + 17, bottom - 13, "PLUGINS", 11, "#627594", 700));
    for (const [i, name] of plugins.entries()) {
      const x = x0 + 79 + i * 143;
      const color = colors[name] ?? "#566a88";
      const effect = f?.step.effects.find((e) => e.plugin === name);
      const sending = f?.step.from === name;
      const hot =
        selected !== null
          ? selected === "@" + name
          : activePlugin?.plugin === name;
      if (sending) {
        const d = `M${x} ${bottom} V${bottom - 7} Q${x} ${bottom - 46} ${x - 35} ${bottom - 46} H33 Q16 ${bottom - 46} 16 ${bottom - 63} V${top.y + 17} Q16 ${top.y} 33 ${top.y} H${top.x - 84}`;
        wire(
          d,
          { x: top.x - 84, y: top.y },
          0,
          true,
          !!(f?.phase === "Capture" && !current),
          blue,
        );
      }
      if (effect) {
        const end = { x: x + 23, y: bottom };
        const d = `M${top.x + 84} ${top.y} H${width - 33} Q${width - 16} ${top.y} ${width - 16} ${top.y + 17} V${bottom - 79} Q${width - 16} ${bottom - 62} ${width - 33} ${bottom - 62} H${end.x + 27} Q${end.x} ${bottom - 62} ${end.x} ${bottom - 36} V${bottom}`;
        wire(d, end, 90, true, activePlugin?.plugin === name, teal);
      }
      nodes.push(
        g(
          {
            key: "plugin:" + name,
            class: "node",
            ...action("node", "@" + name),
          },
          rect({
            x: x - 64,
            y: bottom,
            width: 128,
            height: 46,
            rx: 9,
            stroke: hot ? color : "#d4deed",
            "stroke-width": hot ? 2 : 1,
            fill: "#fff",
          }),
          icon(x - 51, bottom + 13, name, color),
          label(x - 23, bottom + 28, clip(pluginName(name), 10), 14, ink, 650),
          (hot || sending || effect) &&
            circle({ cx: x + 51, cy: bottom + 12, r: 3, fill: color }),
        ),
      );
    }
  }
  return root(
    {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: "group",
      "aria-label": "Component and plugin flow",
    },
    ...lines,
    ...nodes,
    g(
      { id: "packet", opacity: 0, "pointer-events": "none" },
      circle({ r: 12, fill: accent, opacity: 0.18 }),
      circle({ r: 6, fill: accent, stroke: "white", "stroke-width": 2 }),
    ),
  );
}
