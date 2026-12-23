import { type Flow, type Step, type Action } from "./graph.ts";

export type Point = { x: number; y: number };
export type Camera = Point & { scale: number };
export type Link = { from: string; action: string };
export type Box = { width: number; height: number };

export type Movement = { ids: string[]; dx: number; dy: number };
export type Marquee = Point & Box & { ids: string[] };

// Live feedback and the undoable commit both translate the original positions.
export function translate(flow: Flow, { ids, dx, dy }: Movement): Flow {
  const moving = new Set(ids);
  return {
    ...flow,
    nodes: flow.nodes.map((n) =>
      moving.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n,
    ),
  };
}

export function fit(flow: Flow, box: Box): Camera {
  const xs = flow.nodes.map((n) => n.x),
    ys = flow.nodes.map((n) => n.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  const scale = Math.max(
    0.08,
    Math.min(
      1.25,
      (box.width - 44) / (w + 326),
      (box.height - 142) / (h + 110),
    ),
  );
  return {
    x: box.width / 2 - (x + w / 2 + 16) * scale,
    y: box.height / 2 + 4 - (y + h / 2) * scale,
    scale,
  };
}
export function zoom(cam: Camera, at: Point, factor: number): Camera {
  const scale = Math.max(0.08, Math.min(2.4, cam.scale * factor));
  return {
    scale,
    x: at.x - ((at.x - cam.x) * scale) / cam.scale,
    y: at.y - ((at.y - cam.y) * scale) / cam.scale,
  };
}

type XY = [number, number];
function towards([x, y]: XY, [u, v]: XY, len: number): XY {
  const k = Math.min(0.49, len / Math.max(1, Math.hypot(u - x, v - y)));
  return [x + k * (u - x), y + k * (v - y)];
}
function line(points: XY[]) {
  let d = "M" + points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    d +=
      " L" +
      towards(p, points[i - 1], 16) +
      " Q" +
      p +
      " " +
      towards(p, points[i + 1], 16);
  }
  return d + " L" + points.at(-1);
}

function route(a: Step, b: Step, action: Action) {
  const { x, y } = a,
    { x: u, y: v } = b,
    dx = u - x,
    dy = v - y;
  const h = a.kind === "start" ? 27 : 42,
    k = b.kind === "start" ? 27 : 42;
  const side = Math.sign(dx) || 1,
    down = Math.sign(dy) || 1;
  let points: XY[],
    label: XY = [(x + u) / 2, (y + v) / 2];
  if (a === b) {
    points = [
      [x + 112, y],
      [x + 158, y],
      [x + 158, y - 80],
      [x, y - 80],
      [x, y - h],
    ];
    label = [x + 80, y - 80];
  } else if (
    a.kind === "save" &&
    b.kind === "dashboard" &&
    Math.abs(dx) < 130
  ) {
    const gutter = Math.max(u, x) + 158;
    points = [
      [x + 112, y],
      [gutter, y],
      [gutter, v],
      [u + 112, v],
    ];
    label = [gutter, (v + y) / 2];
  } else if (
    a.kind === "request" &&
    action.id === "error" &&
    Math.abs(dx) < 180 &&
    dy < -100
  ) {
    const lane = Math.max(x, u) + 154;
    points = [
      [x + 58, y - h],
      [x + 58, y - 72],
      [lane, y - 72],
      [lane, v + 72],
      [u + 58, v + 72],
      [u + 58, v + k],
    ];
    label = [lane, (v + y) / 2];
  } else if (Math.abs(dx) > 255 && Math.abs(dy) > 64) {
    const from = y + (a.kind === "login" ? down * 18 : 0);
    points = [
      [x + side * 112, from],
      [label[0], from],
      [label[0], v],
      [u - side * 112, v],
    ];
    label[1] = (from + v) / 2;
  } else if (Math.abs(dx) > 235) {
    points = [
      [x + side * 112, y],
      [label[0], y],
      [label[0], v],
      [u - side * 112, v],
    ];
    if (y === v) points = [points[0], points[3]];
  } else {
    points = [
      [x, y + h * down],
      [x, label[1]],
      [u, label[1]],
      [u, v - k * down],
    ];
    if (x === u) points = [points[0], points[3]];
  }
  return { d: line(points), pos: label };
}

// Parallel outcomes share a wire. The step's action list retains each one.
export function wires(flow: Flow, selected: string) {
  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const result = [];
  for (const a of flow.nodes)
    for (const action of a.actions) {
      const b = nodes.get(action.to);
      if (!b) continue;
      const id = a.id + ":" + b.id;
      if (seen.has(id)) continue;
      seen.add(id);
      const back = b.actions.some((o) => o.to === a.id) && a !== b;
      const two = back && a.kind !== "request" && b.kind !== "request";
      if (two) seen.add(b.id + ":" + a.id);
      const reverse = two && selected === b.id;
      const from = reverse ? b : a;
      const to = reverse ? a : b;
      const connections = from.actions.filter((o) => o.to === to.id);
      const caption = connections[0];
      const label =
        caption.id === "next" && ["Continue", "Start"].includes(caption.label)
          ? ""
          : caption.label;
      const hint =
        connections.map((c) => c.label).join(" / ") +
        " · Click to edit, drag to reconnect";
      const { d, pos } = route(a, b, action);
      const color = from.id === selected ? "blue" : "gray";
      result.push({
        id,
        d,
        from: from.id,
        action: caption.id,
        label,
        hint,
        color,
        x: pos[0],
        y: pos[1],
        style: `left:${pos[0]}px;top:${pos[1]}px`,
        start: two ? "url(#back-" + color + ")" : "none",
        end: "url(#arrow-" + color + ")",
      });
    }
  return result;
}
