// The plot: nodes, ports, links and the link being drawn, as a tree of plain
// svg data (the plugin renders and diffs it). Pure: the same state always
// draws the same picture. The window of the plot is fixed — the board, pixel
// for pixel — and the world slides under it by a CSS transform on the group:
// a style transform repaints everywhere, where changed attribute geometry
// (the old viewBox) does not — some WebKit builds skip that repaint, and the
// plot stands still till release. The pointer arrives in the board's pixels;
// the editor takes it into the world at the boundary (`toWorld`). The minimap
// is not svg: the app draws it from `mapLayout` as an HTML layer pinned to
// the screen, so it holds its corner while the world moves.

import type { SvgNode } from "@pavlus/client/plugins/svg";
import {
  circle,
  g,
  path,
  rect,
  root,
  text,
} from "@pavlus/client/plugins/svg/h";
import {
  CELL,
  type Drag,
  fnSigOf,
  type GEdge,
  type GNode,
  IN_Y,
  inAt,
  NO_SEL,
  nodeH,
  nodeW,
  OUT_VIEW,
  OUT_Y,
  outAt,
  outLines,
  PV,
  type Sel,
  SPECS,
  type Spec,
  titleOf,
  type Vp,
} from "../../core/model.ts";
import type { WizMark } from "./wiz.ts";

export const MIN_Z = 0.2;
export const MAX_Z = 2.5;

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** The board starts this big, until its box is measured. */
export const START_W = 1180;
export const START_H = 740;

/** The minimap's box on the page (in px), and the pad of world it always shows. */
export const MAP = { w: 156, h: 104, pad: 40 };

/** The board's px, taken into the world: the one place this conversion lives
    (the window of the plot is fixed, so the pointer arrives in the board's
    pixels and everything the user means is this much of the world). */
export const toWorld = (
  v: Vp,
  px: number,
  py: number,
): { x: number; y: number } => ({
  x: v.x + px / v.z,
  y: v.y + py / v.z,
});

/** The window of the plot never changes: it is the board itself, pixel for
    pixel. The world moves, the window does not. */
export const viewBoxOf = (v: Vp): string =>
  `0 0 ${r1(v.w ?? START_W)} ${r1(v.h ?? START_H)}`;

/** The world, slid under the fixed window: the view's opposite, scaled. This
    rides in the style, on the group that holds the world — a style transform
    repaints in every browser, where an attribute rewrite of the geometry does
    not (some WebKit builds skip that repaint, and the plot freezes). */
export const worldStyle = (v: Vp): string =>
  `transform:translate(${r1(-v.x * v.z)}px, ${r1(-v.y * v.z)}px) scale(${v.z});transform-origin:0 0`;

const clampZ = (z: number): number => Math.min(MAX_Z, Math.max(MIN_Z, z));

/** Zooms by a factor around a point of the board (px from its corner). */
export function zoomAt(v: Vp, factor: number, px: number, py: number): Vp {
  const z = clampZ(v.z * factor);
  const at = toWorld(v, px, py);
  return { ...v, x: at.x - px / z, y: at.y - py / z, z };
}

/** The part of the board the fit may use, in its own px: the floating
    panels take their share of the screen, and the fit centers the scheme
    in what is left. */
export interface FitArea {
  /** the left edge of the safe region — the aside's width, when it stands open */
  x?: number;
  /** the top edge of the safe region */
  y?: number;
  /** the size of the safe region; what is left of the board to the corners */
  w?: number;
  h?: number;
  /** the most the fit zooms in — 1 keeps a small scheme at its natural size */
  maxZ?: number;
}

/** Shows every node, centered in the safe region of the board: the middle
    of the scheme lands on the middle of the region, both ways, and the
    zoom holds the whole scheme — pad and all — inside that region. */
export function fitView(v: Vp, nodes: GNode[], area?: FitArea): Vp {
  if (!nodes.length) return { ...v, x: -60, y: -40, z: 1 };
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + nodeW(n)));
  const maxY = Math.max(...nodes.map((n) => n.y + nodeH(n)));
  const W = v.w ?? START_W;
  const H = v.h ?? START_H;
  const ax = area?.x ?? 0;
  const ay = area?.y ?? 0;
  const aw = Math.min(area?.w ?? W, W - ax);
  const ah = Math.min(area?.h ?? H, H - ay);
  const pad = 48;
  const bw = maxX - minX + pad * 2;
  const bh = maxY - minY + pad * 2;
  const z = clampZ(Math.min(aw / bw, ah / bh, area?.maxZ ?? MAX_Z));
  return {
    ...v,
    x: (minX + maxX) / 2 - (ax + aw / 2) / z,
    y: (minY + maxY) / 2 - (ay + ah / 2) / z,
    z,
  };
}

export interface Board {
  nodes: GNode[];
  edges: GEdge[];
  vp: Vp;
  sel: Sel;
  drag: Drag | null;
  vals: Record<string, string>;
  errs: Record<string, string>;
  /** the trail of boards: while it runs, the Function's inputs wear their
      loose stubs — the plot itself has no need of them */
  fnPath: { id: string }[];
  /** the wizard's mark: the block, the port or the empty spot its light
      falls on this beat (none: nothing wears the light) */
  wizMark?: WizMark | null;
}

const short = (s: string, n: number): string =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

/** The cubic that a link follows: out of one block, into another. It leaves
    and lands along the blocks' sides, reaching half as far as the link runs,
    so the bend stays smooth at any distance; a link that runs backwards
    swings wide, and never folds flat over the block it came from. */
export const linkPath = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): string => {
  const dx = b.x - a.x;
  const k = Math.max(36, Math.abs(dx) / 2, dx < 0 ? 90 : 0);
  return `M${r1(a.x)} ${r1(a.y)} C${r1(a.x + k)} ${r1(a.y)}, ${r1(b.x - k)} ${r1(b.y)}, ${r1(b.x)} ${r1(b.y)}`;
};

/** One of the four quiet hues a link can wear. */
const HUES = 4;

/** The hue of every link, by the flow of the data it carries. A link takes
    the hue of the link that feeds its block, so one flow reads as one colour
    from its source to the end; a block with several links out keeps the flow
    on its first link and lets every branch start a hue of its own. Where
    flows melt together — a block fed by many — the block carries the hue of
    its first input: there the colour cannot stay true, so it stays close.
    The walk runs with the flow (a block only speaks once its inputs have),
    and a loop in the links cannot trap it: what the flow never reaches takes
    its turn by its place, with the hues known by then. */
export function flowHues(nodes: GNode[], edges: GEdge[]): Map<string, number> {
  const hue = new Map<string, number>();
  const ins = new Map<string, GEdge[]>();
  const outs = new Map<string, GEdge[]>();
  for (const e of edges) {
    const to = ins.get(e.to);
    if (to) to.push(e);
    else ins.set(e.to, [e]);
    const from = outs.get(e.from);
    if (from) from.push(e);
    else outs.set(e.from, [e]);
  }
  // the walk: the blocks whose inputs are all met, in the order they free up
  const left = new Map<string, number>();
  for (const n of nodes) left.set(n.id, ins.get(n.id)?.length ?? 0);
  const queue = nodes.filter((n) => left.get(n.id) === 0);
  const seen = new Set(queue.map((n) => n.id));
  for (let i = 0; i < queue.length; i += 1) {
    for (const e of outs.get(queue[i].id) ?? []) {
      const rest = (left.get(e.to) ?? 1) - 1;
      left.set(e.to, rest);
      const next = nodes.find((m) => m.id === e.to);
      if (rest === 0 && next && !seen.has(next.id)) {
        seen.add(next.id);
        queue.push(next);
      }
    }
  }
  for (const n of nodes) if (!seen.has(n.id)) queue.push(n);
  let fresh = 0;
  for (const n of queue) {
    const out = outs.get(n.id) ?? [];
    if (!out.length) continue;
    const fed = (ins.get(n.id) ?? [])
      .slice()
      .sort((x, y) => x.slot - y.slot)[0];
    const base = fed && hue.has(fed.id) ? hue.get(fed.id)! : fresh++ % HUES;
    out.forEach((e, i) => hue.set(e.id, i === 0 ? base : fresh++ % HUES));
  }
  return hue;
}

const PORT_R = 4.5;

/** The cloth's half-size: the plot has no walls, so the press never runs out
    of cloth, however far the view goes. */
const BIG = 1_000_000;

/** One item as its cell shows it: five marks, then the dots. */
const cellText = (it: number | string | Record<string, unknown>): string =>
  short(
    typeof it === "string"
      ? it
      : typeof it === "object"
        ? JSON.stringify(it)
        : String(it),
    5,
  );

// ---- the minimap ----

export interface MapBox {
  /** map px per world unit */
  s: number;
  /** the stretch of the world the map shows */
  region: { x: number; y: number; w: number; h: number };
  /** where the world sits in the box (the letterbox), in map px */
  ox: number;
  oy: number;
}

/** The map drawn out: a dot per node, a hairline per link, the window of the view. */
export interface MapLayout extends MapBox {
  dots: { id: string; style: string }[];
  lines: { id: string; style: string }[];
  /** the window of the view, as the style of one box */
  view: string;
}

/** The colour a node's dot wears, by the group of its kind. */
const MAP_VAR: Record<Spec["group"], string> = {
  value: "value",
  math: "math",
  pipeline: "pipe",
  logic: "logic",
  text: "cyan",
  func: "fn",
  show: "show",
};

/** The stretch of world the map shows: the nodes and the view, plus a pad. */
export function mapBoxOf(v: Vp, nodes: GNode[]): MapBox {
  const W = v.w ?? START_W;
  const H = v.h ?? START_H;
  const lo = (f: (n: GNode) => number, first: number): number =>
    Math.min(first, ...nodes.map(f));
  const hi = (f: (n: GNode) => number, first: number): number =>
    Math.max(first, ...nodes.map(f));
  const x0 = lo((n) => n.x, v.x) - MAP.pad;
  const y0 = lo((n) => n.y, v.y) - MAP.pad;
  const x1 = hi((n) => n.x + nodeW(n), v.x + W / v.z) + MAP.pad;
  const y1 = hi((n) => n.y + nodeH(n), v.y + H / v.z) + MAP.pad;
  const region = {
    x: x0,
    y: y0,
    w: Math.max(1, x1 - x0),
    h: Math.max(1, y1 - y0),
  };
  const s = Math.min(MAP.w / region.w, MAP.h / region.h);
  return {
    s,
    region,
    ox: (MAP.w - region.w * s) / 2,
    oy: (MAP.h - region.h * s) / 2,
  };
}

/**
 * The map, as ready styles for the HTML layer: `hold` keeps the stretch still
 * while the map itself is being dragged (so the world does not swim under it).
 */
export function mapLayout(
  v: Vp,
  nodes: GNode[],
  edges: GEdge[],
  hold: MapBox | null = null,
): MapLayout {
  const { s, region, ox, oy } = hold ?? mapBoxOf(v, nodes);
  const px = (wx: number): number => ox + (wx - region.x) * s;
  const py = (wy: number): number => oy + (wy - region.y) * s;
  const dots = nodes.map((n) => ({
    id: n.id,
    style: `left:${r1(px(n.x))}px;top:${r1(py(n.y))}px;width:${r1(
      Math.max(4, nodeW(n) * s),
    )}px;height:${r1(Math.max(4, nodeH(n) * s))}px;background:var(--vp-${
      MAP_VAR[SPECS[n.kind].group]
    })`,
  }));
  const hues = flowHues(nodes, edges);
  const lines: { id: string; style: string }[] = edges.flatMap((e) => {
    const a = nodes.find((n) => n.id === e.from);
    const t = nodes.find((n) => n.id === e.to);
    if (!a || !t) return [];
    const x1m = px(a.x + nodeW(a));
    const y1m = py(a.y + OUT_Y);
    const x2m = px(t.x);
    const y2m = py(t.y + IN_Y[e.slot]);
    return [
      {
        id: e.id,
        style: `left:${r1(x1m)}px;top:${r1(y1m)}px;width:${r1(
          Math.max(1, Math.hypot(x2m - x1m, y2m - y1m)),
        )}px;transform:rotate(${Math.atan2(y2m - y1m, x2m - x1m).toFixed(3)}rad);background:var(--vp-e${(hues.get(e.id) ?? 0) + 1})`,
      },
    ];
  });
  const W = v.w ?? START_W;
  const H = v.h ?? START_H;
  const view = `left:${r1(px(v.x))}px;top:${r1(py(v.y))}px;width:${r1(
    Math.max(6, (W / v.z) * s),
  )}px;height:${r1(Math.max(4, (H / v.z) * s))}px`;
  return { s, region, ox, oy, dots, lines, view };
}

// ---- one block, as the tree draws it ----

/** What a block's drawing needs from the board it stands on. */
interface NodeCtx {
  vals: Record<string, string>;
  errs: Record<string, string>;
  sel: Sel;
  /** inside a Function: the inputs wear their loose stubs */
  inFn: boolean;
  /** live on the plot: the keys, ids and handlers belong to the app. A
      block drawn in a frame is quiet — it only shows, and the button of its
      own Function still answers, so the picture unfolds step by step. */
  live: boolean;
  /** the Functions this drawing sits inside (they name its key) */
  path: string[];
  /** the wizard's mark: the block or port its light falls on (the mark's
      id says the block; only a live block can wear the light) */
  wiz?: WizMark | null;
}

/** One block of the plot, with its ports, cells, rows and answer. */
function nodeTree(ctx: NodeCtx, n: GNode): SvgNode {
  const spec = SPECS[n.kind];
  const val = ctx.vals[n.id] ?? "";
  const err = ctx.errs[n.id] ?? "";
  const shown = err || val;
  // the Out draws as wide and tall as its answer asks (its box wears no out
  // port, so nothing else moves with it); the rest keep their own sizes
  const isOut = n.kind === "out";
  const W = isOut ? nodeW(n, shown) : nodeW(n);
  const H = isOut ? nodeH(n, shown) : nodeH(n);
  const sel = ctx.sel.kind === "node" && ctx.sel.id === n.id;
  // the wizard's light: the whole block, its out port, or one in port
  const wz = ctx.live ? (ctx.wiz ?? null) : null;
  const wzNode = wz?.part === "" && wz.id === n.id;
  const wzOut = wz?.part === "out" && wz.id === n.id;
  const wzIn = (i: number): boolean =>
    wz?.part === "in" && wz.id === n.id && wz.slot === i;
  const yTitle = 16;
  const yExpr = 30;
  const yVal = H - 11;
  const expr = n.expr?.trim() ?? "";
  // inside a Function, an input wears a loose stub on its left: a relation
  // as if it came in from outside, dotted, and held by nothing
  const stubs: SvgNode[] =
    ctx.inFn && n.kind === "arg"
      ? [
          path({
            key: "STUB",
            class: "vp-stub",
            d: linkPath(
              { x: n.x - 30, y: n.y + OUT_Y },
              { x: n.x, y: n.y + OUT_Y },
            ),
            fill: "none",
          }),
          circle({
            key: "STUBE",
            class: "vp-stub__end",
            cx: n.x - 30,
            cy: n.y + OUT_Y,
            r: 3,
          }),
        ]
      : [];
  // the cells of an array: one row, five at most, then a little “…”
  const items = n.kind === "list" ? (n.items ?? []) : [];
  const cells: SvgNode[] = items.slice(0, CELL.max).map((it, i) => {
    const cx = n.x + 8 + i * (CELL.w + CELL.gap);
    const cy = n.y + 26;
    const word = typeof it === "string";
    return g(
      { key: `C${i}` },
      rect({
        class: `vp-cell${word ? " vp-cell--str" : ""}`,
        x: cx,
        y: cy,
        width: CELL.w,
        height: CELL.h,
        rx: 3.5,
      }),
      text(
        {
          class: "vp-cell__t",
          x: cx + CELL.w / 2,
          y: cy + CELL.h / 2 + 3,
          "text-anchor": "middle",
        },
        cellText(it),
      ),
    );
  });
  if (items.length > CELL.max)
    cells.push(
      text(
        {
          key: "Cmore",
          class: "vp-cell__more",
          x: n.x + 8 + CELL.max * (CELL.w + CELL.gap) + CELL.w / 2,
          y: n.y + 26 + CELL.h / 2 + 3,
          "text-anchor": "middle",
        },
        "…",
      ),
    );
  // the rows of an object: a key, and the value it holds
  const rows: SvgNode[] = (n.kind === "obj" ? (n.fields ?? []) : []).map(
    (f, i) =>
      g(
        { key: `F${i}` },
        text(
          { class: "vp-n__pin", x: n.x + 11, y: n.y + 36 + i * 14 },
          short(f.k, 7),
        ),
        text(
          { class: "vp-n__objval", x: n.x + 52, y: n.y + 36 + i * 14 },
          short(f.v, 6),
        ),
      ),
  );
  // the answer, as the node shows it: the Out wraps it to rows that fit its
  // grown box, every other node keeps one row of dots — and where the cells
  // or the rows already show what the node holds, the value hides
  const valRows: string[] = isOut
    ? outLines(shown, W)
    : err || (!cells.length && !rows.length)
      ? [short(shown, 17)]
      : [];
  const key = ctx.live ? `N${n.id}` : `N${ctx.path.join(">")}${n.id}`;
  return g(
    {
      key,
      class: `vp-n vp-n--${spec.group}${sel ? " is-sel" : ""}${err ? " is-err" : ""}${wzNode ? " is-wiz" : ""}`,
      ...(ctx.live
        ? {
            id: `vp-n-${n.id}`,
            role: "button",
            tabindex: sel ? 0 : -1,
            "aria-label": `${titleOf(n)}${val ? `, ${val}` : ""}${err ? `, ${err}` : ""}`,
            "data-drop": n.id,
            on: {
              pointerdown: {
                id: "nodeDown",
                payload: { id: n.id },
                stop: true,
                prevent: true,
              },
              // a Function opens its own little board: double-click to step inside
              ...(n.kind === "fn"
                ? {
                    dblclick: {
                      id: "nodeEnter",
                      payload: { id: n.id },
                      stop: true,
                    },
                  }
                : {}),
            },
          }
        : {}),
    },
    rect({
      class: "vp-n__box",
      x: n.x,
      y: n.y,
      width: W,
      height: H,
      rx: 7,
    }),
    ...stubs,
    rect({
      class: "vp-n__bar",
      x: n.x,
      y: n.y + 6,
      width: 3,
      height: H - 12,
      rx: 1.5,
    }),
    text({ class: "vp-n__title", x: n.x + 11, y: n.y + yTitle }, titleOf(n)),
    sel
      ? g(
          {
            class: "vp-n__del",
            on: {
              // the press belongs to the button: no drag, no selection —
              // the block stands still and the click surely lands
              pointerdown: { id: "delPress", stop: true, prevent: true },
              click: { id: "nodeDel", payload: { id: n.id }, stop: true },
            },
          },
          circle({ cx: n.x + W - 10, cy: n.y + 11, r: 6.5 }),
          text(
            {
              x: n.x + W - 10,
              y: n.y + 14,
              "text-anchor": "middle",
            },
            "×",
          ),
        )
      : null,
    // the Function's unfold: the button opens its scheme in a dotted frame —
    // on the plot, or in the frame it stands in (the path says where)
    ...(n.kind === "fn" && n.body
      ? [
          g(
            {
              key: "PVB",
              class: "vp-n__pv",
              on: {
                // the press belongs to the button: no drag, no selection —
                // the block stands still and the click surely lands
                pointerdown: { id: "pvPress", stop: true, prevent: true },
                click: {
                  id: "pvToggle",
                  // a block drawn in a frame lives in that frame's body: its
                  // button says where, by the Functions above it
                  payload: ctx.live
                    ? { id: n.id }
                    : { id: n.id, path: ctx.path },
                  stop: true,
                },
              },
            },
            circle({ cx: n.x + W - (sel ? 26 : 10), cy: n.y + 11, r: 6.5 }),
            text(
              {
                x: n.x + W - (sel ? 26 : 10),
                y: n.y + 14,
                "text-anchor": "middle",
              },
              n.pv?.on ? "−" : "+",
            ),
          ),
        ]
      : []),
    // the inputs, on the left
    ...spec.ins.map((port, i) =>
      g(
        { key: `I${i}` },
        text(
          { class: "vp-n__pin", x: n.x + 10, y: n.y + IN_Y[i] + 3 },
          port.name,
        ),
        circle({
          key: `IC${i}`,
          class: `vp-port vp-port--in${wzIn(i) ? " is-wiz" : ""}`,
          cx: n.x,
          cy: n.y + IN_Y[i],
          r: PORT_R,
          ...(ctx.live
            ? {
                "data-drop": `${n.id}:${i}`,
                on: {
                  pointerdown: {
                    id: "inDown",
                    payload: { id: n.id, slot: i },
                    stop: true,
                  },
                },
              }
            : {}),
        }),
      ),
    ),
    // the output, on the right
    ...(spec.out
      ? [
          text(
            {
              class: "vp-n__pin vp-n__pin--out",
              x: n.x + W - 10,
              y: n.y + OUT_Y + 3,
              "text-anchor": "end",
            },
            spec.out.name,
          ),
          circle({
            key: "OC",
            class: `vp-port vp-port--out${wzOut ? " is-wiz" : ""}`,
            cx: n.x + W,
            cy: n.y + OUT_Y,
            r: PORT_R,
            ...(ctx.live
              ? {
                  on: {
                    pointerdown: {
                      id: "outDown",
                      payload: { id: n.id },
                      stop: true,
                    },
                  },
                }
              : {}),
          }),
        ]
      : []),
    // what a pipeline holds, and what it answers
    ...(spec.expr
      ? [
          text(
            { class: "vp-n__expr", x: n.x + 11, y: n.y + yExpr },
            short(fnSigOf(n) || expr || spec.expr.names, 16),
          ),
        ]
      : []),
    ...cells,
    ...rows,
    // the answer, a row of text per line the box holds
    ...valRows.map((line, i) =>
      text(
        {
          key: `V${i}`,
          class: `vp-n__val${err ? " vp-n__val--err" : ""}`,
          x: n.x + 11,
          // a single row sits at the bottom as it always has; the rows of
          // the Out's wrapped answer start below the port and step down
          y:
            valRows.length > 1
              ? n.y + OUT_VIEW.y0 + i * OUT_VIEW.lineH
              : n.y + yVal,
        },
        line,
      ),
    ),
  );
}

// ---- the frames of opened Functions ----

/** The header of a frame, the room its body keeps from the walls (the left
    wall carries the dots of the interface), and how deep unfolding may go. */
const PV_HEAD = 24;
const PV_PAD_L = 44;
const PV_PAD_R = 18;
const PV_PAD_B = 16;
const PV_MAX_DEPTH = 6;

/** The dotted frame of an opened Function, in the coordinates of the board
    its block stands on: it fits its whole scheme — and, recursively, every
    frame opened inside it. */
function pvFrameOf(
  fn: GNode,
  depth: number,
): { x: number; y: number; w: number; h: number; x0: number; y0: number } {
  const bn = fn.body?.nodes ?? [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const eat = (x: number, y: number, w: number, h: number): void => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  for (const m of bn) {
    eat(m.x, m.y, nodeW(m), nodeH(m));
    if (depth < PV_MAX_DEPTH && m.kind === "fn" && m.body && m.pv?.on) {
      const f = pvFrameOf(m, depth + 1);
      eat(f.x, f.y, f.w, f.h);
    }
  }
  if (x0 === Infinity) {
    x0 = 0;
    y0 = 0;
    x1 = 1;
    y1 = 1;
  }
  return {
    x: fn.x,
    y: fn.y + nodeH(fn) + PV.gap,
    w: PV_PAD_L + (x1 - x0) + PV_PAD_R,
    h: PV_HEAD + (y1 - y0) + PV_PAD_B,
    x0,
    y0,
  };
}

/** An opened Function, unfolded where it stands: a dotted frame under its
    block, the body inside at its true size — and every Function of the body
    that is opened too, frame in frame, the whole picture on one plot. The
    frame wears the Function's interface: a dot on its wall for every input,
    and one for the answer. */
function pvTree(fn: GNode, trail: string[], depth: number): SvgNode[] {
  if (!fn.body || depth > PV_MAX_DEPTH) return [];
  const f = pvFrameOf(fn, depth);
  const key = trail.join(">");
  const bn = fn.body.nodes;
  const byId = new Map(bn.map((m) => [m.id, m]));
  const hues = flowHues(bn, fn.body.edges);
  // the fold: a plain button on the top frame; a nested one tells the editor
  // which board it was met on, by the path of Functions above it
  const fold = g(
    {
      key: `PVX${key}`,
      class: "vp-pv__x",
      on: {
        click: {
          id: "pvToggle",
          payload:
            trail.length > 1
              ? { id: fn.id, path: trail.slice(0, -1) }
              : { id: fn.id },
          stop: true,
        },
      },
    },
    circle({ cx: f.x + f.w - 12, cy: f.y + 12, r: 6.5 }),
    text({ x: f.x + f.w - 12, y: f.y + 15, "text-anchor": "middle" }, "−"),
  );
  // the interface: a dot on the wall for every input, and for the answer
  const ports: SvgNode[] = bn.flatMap((m) => {
    if (m.kind === "arg")
      return [
        circle({
          key: `PP${key}${m.id}`,
          class: "vp-pv__port",
          cx: f.x,
          cy: r1(f.y + PV_HEAD + m.y - f.y0 + OUT_Y),
          r: 3.5,
        }),
      ];
    if (m.kind === "out")
      return [
        circle({
          key: `PP${key}${m.id}`,
          class: "vp-pv__port vp-pv__port--out",
          cx: r1(f.x + f.w),
          cy: r1(f.y + PV_HEAD + m.y - f.y0 + IN_Y[0]),
          r: 3.5,
        }),
      ];
    return [];
  });
  // the frames opened inside, drawn first so the body stands above them
  const inner: SvgNode[] =
    depth < PV_MAX_DEPTH
      ? bn.flatMap((m) =>
          m.kind === "fn" && m.body && m.pv?.on
            ? pvTree(m, [...trail, m.id], depth + 1)
            : [],
        )
      : [];
  const links: SvgNode[] = fn.body.edges.flatMap((e) => {
    const a = byId.get(e.from);
    const t = byId.get(e.to);
    if (!a || !t) return [];
    return [
      path({
        key: `PE${key}${e.id}`,
        class: `vp-e vp-e--h${hues.get(e.id) ?? 0}`,
        d: linkPath(outAt(a), inAt(t, e.slot)),
        fill: "none",
      }),
    ];
  });
  const pins: SvgNode[] = fn.body.edges.flatMap((e) => {
    const a = byId.get(e.from);
    const t = byId.get(e.to);
    if (!a || !t) return [];
    const cls = `vp-pin vp-pin--h${hues.get(e.id) ?? 0}`;
    const s = outAt(a);
    const p = inAt(t, e.slot);
    return [
      circle({
        key: `PF${key}${e.id}`,
        class: cls,
        cx: r1(s.x),
        cy: r1(s.y),
        r: 3,
      }),
      circle({
        key: `PG${key}${e.id}`,
        class: cls,
        cx: r1(p.x),
        cy: r1(p.y),
        r: 3,
      }),
    ];
  });
  const quiet: NodeCtx = {
    vals: {},
    errs: {},
    sel: NO_SEL,
    inFn: true,
    live: false,
    path: trail,
  };
  return [
    rect({
      key: `PV${key}`,
      class: "vp-pv",
      x: f.x,
      y: f.y,
      width: r1(f.w),
      height: r1(f.h),
      rx: 9,
    }),
    text(
      { key: `PVT${key}`, class: "vp-pv__name", x: f.x + 10, y: f.y + 15 },
      short(titleOf(fn), 24),
    ),
    fold,
    ...ports,
    g(
      {
        key: `PVC${key}`,
        class: "vp-pv__c",
        transform: `translate(${r1(f.x + PV_PAD_L - f.x0)} ${r1(f.y + PV_HEAD - f.y0)})`,
      },
      ...inner,
      ...links,
      ...bn.map((m) => nodeTree(quiet, byId.get(m.id)!)),
      ...pins,
    ),
  ];
}

export function boardTree(b: Board): SvgNode {
  // a node being dragged stands where the drag says, links and all
  const at = (n: GNode): GNode =>
    b.drag?.kind === "node" && b.drag.id === n.id
      ? { ...n, x: b.drag.x, y: b.drag.y }
      : n;
  const byId = new Map(b.nodes.map((n) => [n.id, at(n)]));

  // ---- the links ----
  // Every link wears the hue of the flow it carries, so one flow reads as one
  // colour across the plot and a knot of links can still be told apart. Where
  // links cross, the cool hues ride above the warm ones — some pass over,
  // some pass under — and the link in hand rides above them all.
  const hues = flowHues(b.nodes, b.edges);
  const orderOf = (e: GEdge): number =>
    b.sel.kind === "edge" && b.sel.id === e.id
      ? 2
      : (hues.get(e.id) ?? 0) < 2
        ? 1
        : 0;
  const edgeNodes: SvgNode[] = b.edges
    .map((e, i) => ({ e, i }))
    .sort((x, y) => orderOf(x.e) - orderOf(y.e) || x.i - y.i)
    .flatMap(({ e }) => {
      const a = byId.get(e.from);
      const t = byId.get(e.to);
      if (!a || !t) return [];
      const d = linkPath(outAt(a), inAt(t, e.slot));
      const sel = b.sel.kind === "edge" && b.sel.id === e.id;
      return [
        path({
          key: `E${e.id}`,
          class: `vp-e vp-e--h${hues.get(e.id) ?? 0}${sel ? " is-sel" : ""}`,
          d,
          fill: "none",
        }),
        path({
          key: `H${e.id}`,
          class: "vp-e__hit",
          d,
          fill: "none",
          on: {
            click: { id: "edgeClick", payload: { id: e.id }, stop: true },
          },
        }),
      ];
    });

  // ---- the nodes ----
  const nodeNodes: SvgNode[] = b.nodes.map((raw) =>
    nodeTree(
      {
        vals: b.vals,
        errs: b.errs,
        sel: b.sel,
        inFn: b.fnPath.length > 0,
        live: true,
        path: [],
        wiz: b.wizMark ?? null,
      },
      byId.get(raw.id)!,
    ),
  );

  // ---- the pins of the links ----
  // A small dot at each end of a link, in the link's hue, drawn above the
  // blocks: even where a line's middle slips under a rectangle, its two ends
  // stay in sight, and the colour says which line they belong to.
  const pinNodes: SvgNode[] = b.edges.flatMap((e) => {
    const a = byId.get(e.from);
    const t = byId.get(e.to);
    if (!a || !t) return [];
    const sel = b.sel.kind === "edge" && b.sel.id === e.id;
    const cls = `vp-pin vp-pin--h${hues.get(e.id) ?? 0}${sel ? " is-sel" : ""}`;
    const s = outAt(a);
    const p = inAt(t, e.slot);
    return [
      circle({ key: `PO${e.id}`, class: cls, cx: r1(s.x), cy: r1(s.y), r: 3 }),
      circle({ key: `PI${e.id}`, class: cls, cx: r1(p.x), cy: r1(p.y), r: 3 }),
    ];
  });

  // ---- the frames of the Functions opened on the plot ----
  const pvNodes: SvgNode[] = b.nodes.flatMap((raw) => {
    const n = byId.get(raw.id)!;
    return n.kind === "fn" && n.pv?.on ? pvTree(n, [n.id], 1) : [];
  });

  // ---- the link being drawn, and the node carried from the library ----
  const preview: SvgNode[] = [];
  if (b.drag?.kind === "link") {
    const from = byId.get(b.drag.from);
    if (from) {
      preview.push(
        path({
          key: "LINK",
          class: "vp-link",
          d: linkPath(outAt(from), { x: b.drag.x, y: b.drag.y }),
          fill: "none",
        }),
      );
    }
  }
  if (b.drag?.kind === "new" && b.drag.x !== null && b.drag.y !== null) {
    // the ghost of the node: where it would land, drawn like the real thing —
    // held by its middle, for the drop centers the node on the pointer
    const spec = SPECS[b.drag.k];
    const x = b.drag.x - spec.w / 2;
    const y = b.drag.y - spec.h / 2;
    preview.push(
      g({ key: "GHOST", class: `vp-n vp-n--${spec.group} vp-ghost` }, [
        rect({
          class: "vp-n__box",
          x,
          y,
          width: spec.w,
          height: spec.h,
          rx: 7,
        }),
        rect({
          class: "vp-n__bar",
          x,
          y: y + 6,
          width: 3,
          height: spec.h - 12,
          rx: 1.5,
        }),
        text({ class: "vp-n__title", x: x + 11, y: y + 16 }, spec.title),
      ]),
    );
  }
  // the wizard's empty spot: where the shown step would land its block, a
  // dashed ghost with the block's name, so the light falls on the place
  if (b.wizMark?.part === "spot") {
    const m = b.wizMark;
    preview.push(
      g({ key: "WIZSPOT", class: "vp-wiz-spot" }, [
        rect({
          class: "vp-wiz-spot__box",
          x: m.x,
          y: m.y,
          width: m.w,
          height: m.h,
          rx: 7,
        }),
        text(
          { class: "vp-wiz-spot__t", x: (m.x ?? 0) + 11, y: (m.y ?? 0) + 16 },
          m.title ?? "",
        ),
      ]),
    );
  }

  return root(
    {
      viewBox: viewBoxOf(b.vp),
      preserveAspectRatio: "xMinYMin meet",
      class: `vp-cv${
        b.drag?.kind === "pan" ? " is-pan" : b.drag ? " is-drag" : ""
      }`,
      role: "application",
      "aria-label":
        "The plot: drag nodes, draw links, Shift or Cmd and the wheel zoom",
    },
    // the world: everything in the world's coordinates, slid under the fixed
    // window by its style (see worldStyle). The cloth under it all takes any
    // press, and it is as wide as the world itself: a small one left the far
    // corners of the screen dead when the view was zoomed out past a third.
    // The press is taken by the app (no text selection, no autoscroll while a
    // pan is under way)
    g(
      { class: "vp-w", style: worldStyle(b.vp) },
      rect({
        key: "BG",
        class: "vp-bg",
        x: -BIG,
        y: -BIG,
        width: BIG * 2,
        height: BIG * 2,
        on: { pointerdown: { id: "cvDown", prevent: true } },
      }),
      ...edgeNodes,
      ...nodeNodes,
      ...pinNodes,
      ...pvNodes,
      ...preview,
    ),
  );
}
