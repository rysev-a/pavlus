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
const blue = "var(--blue)",
  teal = "var(--wire-green)",
  gray = "var(--wire-muted)",
  ink = "var(--ink)";
const colors: Record<string, string> = {
  dom: "var(--wire-green)",
  http: "var(--blue)",
  store: "var(--wire-store)",
  time: "var(--wire-time)",
};
export const pluginName = (id: string) =>
  id === "pg"
    ? "PostgreSQL"
    : ["http", "dom", "ws", "svg"].includes(id)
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
function horizontalWire(from: Point, to: Point) {
  const bend = (to.x - from.x) * 0.63;
  return `M${from.x} ${from.y}C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
}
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
  horizontal = false,
  offsets: Record<string, Point> = {},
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
  const backend = f?.step.runtime === "Node.js";
  const server = new Set(r.info.serverPlugins);
  const client = new Set(r.info.plugins);
  // Shared collectors have one combined inventory. Keep shared names on both sides.
  if (r.info.fullstack && server.size) {
    const used = new Set(
      r.steps
        .filter((step) => step.runtime !== "Node.js")
        .flatMap((step) => step.effects.map((e) => e.plugin)),
    );
    for (const id of server) if (!used.has(id)) client.delete(id);
  }
  const activeSide = backend ? server : client;
  for (const e of f?.step.effects ?? []) activeSide.add(e.plugin);
  if (f?.step.from) activeSide.add(f.step.from);
  const rails = [
    {
      id: "client",
      label: server.size ? "FRONTEND" : "PLUGINS",
      plugins: [...client],
    },
    { id: "server", label: "BACKEND", plugins: [...server] },
  ].filter((group) => group.plugins.length);
  const count = Math.max(0, client.size, server.size);
  const cols = Math.max(1, ...Array.from(levels.values(), (a) => a.length));
  // On wide canvases plugins sit next to the root, with one column per
  // component depth. Keep the same keys, interactions and animation paths.
  const halfWidth = horizontal ? 74 : 84;
  const halfHeight = horizontal ? 24 : 32;
  const rail = rails.length ? 174 : 0;
  const railHeight =
    (client.size + server.size) * 38 +
    rails.length * 28 +
    Math.max(0, rails.length - 1) * 10;
  const pitch = 2 * halfWidth + 42;
  const bottom = levels.size * 123 + 58;
  const width = horizontal
    ? rail + 2 * halfWidth + 24 + (levels.size - 1) * pitch
    : Math.max(544, cols * 182 + 72, count * 143 + 94);
  const height = horizontal
    ? Math.max(cols * 66, railHeight)
    : bottom + (rails.length ? 99 + (rails.length - 1) * 118 : 0);
  const positions = new Map<string, Point>();
  for (const [depth, row] of levels) {
    row.forEach((p, i) =>
      positions.set(
        p,
        horizontal
          ? {
              x: rail + halfWidth + 12 + depth * pitch,
              y: height / 2 + (i - (row.length - 1) / 2) * 66,
            }
          : {
              x:
                width / 2 +
                (i - (row.length - 1) / 2) * (row.length < 3 ? 214 : 182),
              y: 58 + depth * 123,
            },
      ),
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
      const a = horizontal
        ? { x: up.x + halfWidth, y: up.y }
        : { x: up.x, y: up.y + halfHeight };
      const b = horizontal ? { x: x - halfWidth, y } : { x, y: y - halfHeight };
      const [from, to] = bubble ? [b, a] : [a, b];
      const mid = (from.y + to.y) / 2;
      const d = horizontal
        ? horizontalWire(from, to)
        : `M${from.x} ${from.y}C${from.x} ${mid + 14 * (bubble ? -1 : 1)} ${to.x} ${mid - 14 * (bubble ? -1 : 1)} ${to.x} ${to.y}`;
      const isEdge =
        f?.phase === "Capture"
          ? current === p
          : bubble &&
            f?.path === parent(p) &&
            visited &&
            outgoing?.kind === "out" &&
            outgoing.effects.length;
      wire(
        d,
        to,
        horizontal ? (bubble ? 180 : 0) : bubble ? -90 : 90,
        visited,
        !!isEdge,
      );
    }
    const stroke = active
      ? accent
      : visited
        ? "var(--wire-used)"
        : "var(--wire-border)";
    const bounds = {
      x: x - halfWidth,
      y: y - halfHeight,
      width: 2 * halfWidth,
      height: 2 * halfHeight,
      rx: horizontal ? 7 : 11,
    };
    const labelX = bounds.x + (horizontal ? 36 : 55);
    nodes.push(
      g(
        { key: "node:" + p, class: "node", ...action("node", p) },
        title({}, p || r.info.name),
        active &&
          rect({
            x: bounds.x - 4,
            y: bounds.y - 4,
            width: bounds.width + 8,
            height: bounds.height + 8,
            rx: bounds.rx + 4,
            fill: accent,
            opacity: 0.11,
          }),
        rect({ ...bounds, y: bounds.y + 2, fill: "#162647", opacity: 0.055 }),
        rect({
          ...bounds,
          fill: active
            ? bubble
              ? "var(--wire-return)"
              : "var(--tint)"
            : "var(--wire-surface)",
          stroke,
          "stroke-width": active ? 2 : 1.35,
        }),
        !horizontal &&
          rect({
            x: x - 71,
            y: y - 16,
            width: 32,
            height: 32,
            rx: 8,
            fill: visited ? "var(--tint)" : "var(--back)",
          }),
        icon(
          bounds.x + (horizontal ? 9 : 19),
          y - 10,
          p ? "module" : "app",
          visited ? blue : "var(--weak)",
        ),
        label(labelX, y - 4, clip(display(r, p), 14), 14.5, ink, 700),
        label(
          labelX,
          y + 13,
          clip(txt || (p ? "Component" : "Application"), 18),
          12,
          visited ? accent : "var(--weak)",
          500,
        ),
        active &&
          circle({
            cx: x + halfWidth - 10,
            cy: bounds.y + 9,
            r: 3,
            fill: accent,
          }),
      ),
    );
    if (kids) {
      const fx = horizontal ? x + halfWidth - 1 : x;
      const fy = horizontal ? y : y + 31;
      nodes.push(
        g(
          { key: "fold:" + p, ...action("foldNode", p) },
          title({}, folded.includes(p) ? "Expand" : "Collapse"),
          circle({
            cx: fx,
            cy: fy,
            r: 9,
            fill: "var(--wire-surface)",
            stroke: "var(--wire-muted)",
          }),
          path({
            d:
              `M${fx - 4} ${fy}h8` +
              (folded.includes(p) ? ` M${fx} ${fy - 4}v8` : ""),
            stroke: blue,
            "stroke-width": 1.5,
          }),
        ),
      );
    }
  }
  let railY = (height - railHeight) / 2;
  for (const [index, group] of rails.entries()) {
    const { id, plugins } = group;
    const isServer = id === "server";
    const groupKey = "rail:" + id;
    const shift = offsets[groupKey] ?? { x: 0, y: 0 };
    const total = plugins.length * 143 + 16;
    const frame = horizontal
      ? {
          x: 2 + shift.x,
          y: railY + shift.y,
          width: 132,
          height: plugins.length * 38 + 28,
        }
      : {
          x: (width - total) / 2 + shift.x,
          y: bottom - 36 + index * 118 + shift.y,
          width: total,
          height: 108,
        };
    railY += frame.height + 10;
    lines.push(
      rect({
        ...frame,
        "data-move-plugin": groupKey,
        cursor: "grab",
        rx: 14,
        fill: "var(--wire-rail)",
        stroke: "var(--wire-border)",
        "stroke-dasharray": "5 4",
      }),
    );
    nodes.push(
      g(
        { "data-move-plugin": groupKey, cursor: "grab" },
        title({}, "Drag this group · Fit restores layout"),
        rect({
          x: frame.x,
          y: frame.y,
          width: frame.width,
          height: horizontal ? 23 : 32,
          fill: "transparent",
        }),
        label(
          frame.x + 17,
          frame.y + (horizontal ? 19 : 23),
          group.label,
          11,
          "var(--weak)",
          700,
        ),
        path({
          d: "M0 0h12 M0 4h12 M0 8h12",
          transform: `translate(${frame.x + frame.width - 26} ${frame.y + (horizontal ? 11 : 14)})`,
          stroke: "var(--weak)",
          "stroke-width": 1.5,
        }),
      ),
    );
    for (const [i, name] of plugins.entries()) {
      const key = id + ":" + name;
      const selection = isServer ? "@server:" + name : "@" + name;
      const offset = offsets[key] ?? { x: 0, y: 0 };
      const x = frame.x + (horizontal ? 66 : 79 + i * 143) + offset.x;
      const y = frame.y + (horizontal ? 24 + i * 38 : 36) + offset.y;
      const pluginWidth = horizontal ? 114 : 128;
      const pluginHeight = horizontal ? 32 : 46;
      const middle = y + pluginHeight / 2;
      const color = colors[name] ?? "var(--weak)";
      const effect =
        backend === isServer && f?.step.effects.find((e) => e.plugin === name);
      const sending =
        backend === isServer &&
        (f?.step.from === name ||
          (isServer &&
            name === "http" &&
            f?.step.message.id === "http.request"));
      const hot =
        selected !== null
          ? selected === selection
          : backend === isServer && activePlugin?.plugin === name;
      if (offset.x || offset.y || shift.x || shift.y || index > 0) {
        // Connect the facing edges when a plugin is no longer in its original slot.
        const dx = x - top.x,
          dy = middle - top.y;
        const across = Math.abs(dx) > Math.abs(dy);
        const dir = (across ? dx : dy) >= 0 ? 1 : -1;
        const connect = (out: boolean) => {
          const gap = out ? 7 : -7;
          const app = across
            ? { x: top.x + dir * halfWidth, y: top.y + gap }
            : { x: top.x + gap, y: top.y + dir * halfHeight };
          const port = across
            ? { x: x - (dir * pluginWidth) / 2, y: middle + gap }
            : { x: x + gap, y: middle - (dir * pluginHeight) / 2 };
          const [a, b] = out ? [app, port] : [port, app];
          const mid = (a.y + b.y) / 2;
          const d = across
            ? horizontalWire(a, b)
            : `M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
          wire(
            d,
            b,
            (across ? 0 : 90) + (dir === (out ? 1 : -1) ? 0 : 180),
            true,
            out
              ? activePlugin?.plugin === name
              : f?.phase === "Capture" && !current,
            out ? teal : blue,
          );
        };
        if (sending) connect(false);
        if (effect) connect(true);
      } else if (horizontal) {
        const input = { x: top.x - halfWidth, y: top.y - 9 };
        const output = { x: top.x - halfWidth, y: top.y + 9 };
        const edge = { x: x + pluginWidth / 2, y: middle };
        if (sending)
          wire(
            horizontalWire(edge, input),
            input,
            0,
            true,
            !!(f?.phase === "Capture" && !current),
            blue,
          );
        if (effect)
          wire(
            horizontalWire(output, edge),
            edge,
            180,
            true,
            activePlugin?.plugin === name,
            teal,
          );
      } else {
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
      }
      nodes.push(
        g(
          {
            key: "plugin:" + key,
            class: "node",
            ...action("node", selection),
            "data-move-plugin": key,
            cursor: "grab",
          },
          title({}, group.label + " · " + pluginName(name) + " · Drag to move"),
          rect({
            x: x - pluginWidth / 2,
            y,
            width: pluginWidth,
            height: pluginHeight,
            rx: 9,
            stroke: hot ? color : "var(--wire-border)",
            "stroke-width": hot ? 2 : 1,
            fill: "var(--wire-surface)",
          }),
          icon(
            x - pluginWidth / 2 + 10,
            middle - 10,
            name === "pg" ? "store" : name,
            color,
          ),
          label(
            x - pluginWidth / 2 + 37,
            middle + 5,
            clip(pluginName(name), 10),
            horizontal && pluginName(name).length > 8 ? 12 : 14,
            ink,
            650,
          ),
          (hot || sending || effect) &&
            circle({
              cx: x + pluginWidth / 2 - 9,
              cy: y + 9,
              r: 3,
              fill: color,
            }),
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
