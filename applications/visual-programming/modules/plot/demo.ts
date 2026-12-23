// The moving picture of an exercise: an algorithm as a list of steps, and
// every step as a scene the plot can draw — a row of cells with marks and
// pointers, a tree, a net of nodes, a table, the buckets of a hash. Pure
// data in, shapes out: the editor only asks "what does this step look like".

import { evaluate } from "../../core/engine.ts";
import type { GEdge, GNode } from "../../core/model.ts";
import { titleOf } from "../../core/model.ts";

/** The tone of a mark: compared, swapped, the one at work, settled, picked. */
export type Mark = "cmp" | "swap" | "hot" | "done" | "pick";

/** One box of an array row: what it reads and how it is marked. */
export interface Cell {
  s: string;
  m?: Mark;
}

/** A word with a place: "i" over cell 3. */
export interface Ptr {
  at: number;
  label: string;
}

/** A chip of the story: i = 3 · swaps = 5. */
export interface Var {
  k: string;
  v: string;
}

/** A knot of a tree or a net: a place, a word, a mark. */
export interface Dot {
  id: string;
  s: string;
  x: number;
  y: number;
  m?: Mark;
}

/** A binary tree scene: its knots, the lines between them, chips. */
export interface TreeView {
  nodes: Dot[];
  edges: [string, string][];
  vars?: Var[];
}

/** A net scene: knots, lines (a weight word each, arrows when `dir`). */
export interface NetView {
  nodes: Dot[];
  edges: { a: string; b: string; w?: string; m?: Mark }[];
  dir?: boolean;
  vars?: Var[];
}

/** A table scene: a head row of words, then rows of cells. */
export interface GridView {
  head: string[];
  rows: Cell[][];
  vars?: Var[];
}

/** The buckets of a hash: a word per bucket, its entries as cells. */
export interface BucketView {
  rows: { k: string; items: Cell[] }[];
  vars?: Var[];
}

/** One frame of the story: a caption and whatever scenes it shows. */
export interface Step {
  say: string;
  /** the main row of cells (an array, the letters of a word) */
  cells?: Cell[];
  /** the second row: what is being built (the output, the counts) */
  aux?: Cell[];
  auxKey?: string;
  ptrs?: Ptr[];
  auxPtrs?: Ptr[];
  vars?: Var[];
  tree?: TreeView;
  net?: NetView;
  grid?: GridView;
  buckets?: BucketView;
}

/** A demo: its name and the steps it plays. */
export interface Demo {
  name: string;
  steps: Step[];
}

// ---- little builders the traces share ----

export const cells = (
  xs: (number | string | boolean)[],
  marks?: Record<number, Mark>,
): Cell[] =>
  xs.map((v, i) => ({
    s: typeof v === "boolean" ? (v ? "T" : "F") : String(v),
    m: marks?.[i],
  }));

export const vr = (k: string, v: number | string | boolean): Var => ({
  k,
  v: String(v),
});

/** The same mark on every cell: a settled row. */
export const allMark = (n: number, m: Mark): Record<number, Mark> => {
  const out: Record<number, Mark> = {};
  for (let i = 0; i < n; i++) out[i] = m;
  return out;
};

// ---- the shapes the template draws ----

export interface ShapeRect {
  k: string;
  cls: string;
  x: string;
  y: string;
  w: string;
  h: string;
}
export interface ShapeLine {
  k: string;
  cls: string;
  x1: string;
  y1: string;
  x2: string;
  y2: string;
}
export interface ShapeCircle {
  k: string;
  cls: string;
  cx: string;
  cy: string;
  r: string;
}
export interface ShapeText {
  k: string;
  cls: string;
  x: string;
  y: string;
  s: string;
  anchor: string;
}

/** A whole frame drawn: the view box and the shapes, ready for the template. */
export interface Shapes {
  box: string;
  rects: ShapeRect[];
  lines: ShapeLine[];
  circles: ShapeCircle[];
  texts: ShapeText[];
}

const CW = 42;
const CH = 28;
const GAP = 4;
const X0 = 14;
const f1 = (n: number): string => String(Math.round(n * 10) / 10);

/** Draws one step: every scene finds its lane, the shapes line up below. */
export function renderStep(st: Step): Shapes {
  const rects: ShapeRect[] = [];
  const lines: ShapeLine[] = [];
  const circles: ShapeCircle[] = [];
  const texts: ShapeText[] = [];
  const txt = (
    k: string,
    x: number,
    y: number,
    s: string,
    cls = "vp-dt",
    anchor = "middle",
  ): void => {
    texts.push({ k, cls, x: f1(x), y: f1(y), s, anchor });
  };
  const scene = st.grid || st.buckets || st.tree || st.net;
  let y = 10;

  // the table: a head row, then the rows of cells
  if (st.grid) {
    const gw = st.grid.rows[0]?.length ?? 0;
    const cw = 44;
    const ch = 26;
    const gx = X0;
    const gy = y + 26;
    st.grid.head.forEach((h, c) =>
      txt(`gh${c}`, gx + c * cw + cw / 2, gy - 8, h, "vp-dt vp-dt--dim"),
    );
    st.grid.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        const x = gx + c * cw;
        const cy = gy + r * (ch + 5);
        rects.push({
          k: `gc${r}-${c}`,
          cls: `vp-cell ${cell.m ? `is-${cell.m}` : ""}`,
          x: f1(x),
          y: f1(cy),
          w: f1(cw - 4),
          h: f1(ch),
        });
        txt(`gt${r}-${c}`, x + (cw - 4) / 2, cy + 17, cell.s);
      });
    });
    y = gy + st.grid.rows.length * (ch + 5);
    const gvs = st.grid.vars ?? [];
    gvs.forEach((v, i) =>
      txt(
        `gv${i}`,
        gx + i * 120 + 8,
        y + 16,
        `${v.k} = ${v.v}`,
        "vp-dt vp-dt--var",
        "start",
      ),
    );
    if (gvs.length) y += 24;
    y += 10;
  }

  // the buckets of a hash: a word and its entries, row by row
  if (st.buckets) {
    const bx = X0;
    const by = y + 18;
    st.buckets.rows.forEach((row, r) => {
      const ry = by + r * 32;
      txt(`bk${r}`, bx, ry + 17, row.k, "vp-dt vp-dt--dim", "start");
      row.items.forEach((cell, i) => {
        const x = bx + 44 + i * (CW + GAP);
        rects.push({
          k: `bc${r}-${i}`,
          cls: `vp-cell ${cell.m ? `is-${cell.m}` : ""}`,
          x: f1(x),
          y: f1(ry),
          w: f1(CW - 6),
          h: f1(24),
        });
        txt(`bt${r}-${i}`, x + (CW - 6) / 2, ry + 16, cell.s);
      });
    });
    y = by + st.buckets.rows.length * 32;
    const bvs = st.buckets.vars ?? [];
    bvs.forEach((v, i) =>
      txt(
        `bv${i}`,
        bx + i * 120 + 8,
        y + 16,
        `${v.k} = ${v.v}`,
        "vp-dt vp-dt--var",
        "start",
      ),
    );
    if (bvs.length) y += 24;
    y += 10;
  }

  // a tree: the knots where the trace put them
  if (st.tree) {
    const at = new Map(st.tree.nodes.map((n) => [n.id, n]));
    for (const [a, b] of st.tree.edges) {
      const p = at.get(a);
      const q = at.get(b);
      if (p && q)
        lines.push({
          k: `te${a}-${b}`,
          cls: "vp-wire",
          x1: f1(p.x),
          y1: f1(p.y),
          x2: f1(q.x),
          y2: f1(q.y),
        });
    }
    st.tree.nodes.forEach((n, i) => {
      circles.push({
        k: `tn${i}`,
        cls: `vp-dot ${n.m ? `is-${n.m}` : ""}`,
        cx: f1(n.x),
        cy: f1(n.y),
        r: "14",
      });
      txt(`tl${i}`, n.x, n.y + 4, n.s);
    });
    y = Math.max(y, ...st.tree.nodes.map((n) => n.y)) + 28;
    const tvs = st.tree.vars ?? [];
    tvs.forEach((v, i) =>
      txt(
        `tv${i}`,
        X0 + i * 120 + 8,
        y + 8,
        `${v.k} = ${v.v}`,
        "vp-dt vp-dt--var",
        "start",
      ),
    );
    if (tvs.length) y += 22;
    y += 6;
  }

  // a net: knots and their wires
  if (st.net) {
    const at = new Map(st.net.nodes.map((n) => [n.id, n]));
    for (const e of st.net.edges) {
      const p = at.get(e.a);
      const q = at.get(e.b);
      if (!p || !q) continue;
      lines.push({
        k: `ne${e.a}-${e.b}`,
        cls: `vp-wire ${e.m ? `is-${e.m}` : ""}`,
        x1: f1(p.x),
        y1: f1(p.y),
        x2: f1(q.x),
        y2: f1(q.y),
      });
      if (e.w) {
        const mx = (p.x + q.x) / 2;
        const my = (p.y + q.y) / 2;
        txt(`nw${e.a}-${e.b}`, mx, my - 4, e.w, "vp-dt vp-dt--dim");
      }
    }
    st.net.nodes.forEach((n, i) => {
      circles.push({
        k: `nn${i}`,
        cls: `vp-dot ${n.m ? `is-${n.m}` : ""}`,
        cx: f1(n.x),
        cy: f1(n.y),
        r: "15",
      });
      txt(`nl${i}`, n.x, n.y + 4, n.s);
    });
    y = Math.max(y, ...st.net.nodes.map((n) => n.y)) + 30;
    const nvs = st.net.vars ?? [];
    nvs.forEach((v, i) =>
      txt(
        `nv${i}`,
        X0 + i * 120 + 8,
        y + 8,
        `${v.k} = ${v.v}`,
        "vp-dt vp-dt--var",
        "start",
      ),
    );
    if (nvs.length) y += 22;
    y += 6;
  }

  // the rows of cells: the main one, and the one being built below it
  if (st.cells) {
    const cy = scene ? Math.max(y + 10, 150) : 46;
    st.cells.forEach((cell, i) => {
      const x = X0 + i * (CW + GAP);
      rects.push({
        k: `c${i}`,
        cls: `vp-cell ${cell.m ? `is-${cell.m}` : ""}`,
        x: f1(x),
        y: f1(cy),
        w: f1(CW),
        h: f1(CH),
      });
      txt(`ct${i}`, x + CW / 2, cy + 18, cell.s);
      txt(`ci${i}`, x + CW / 2, cy + CH + 11, String(i), "vp-dt vp-dt--dim");
    });
    for (const p of st.ptrs ?? [])
      txt(
        `p${p.at}-${p.label}`,
        X0 + p.at * (CW + GAP) + CW / 2,
        cy + CH + 25,
        p.label,
        "vp-dt vp-dt--ptr",
      );
    y = cy + CH + 34;
    if (st.aux) {
      const ay = y + 14;
      if (st.auxKey)
        txt("ak", X0, ay - 4, st.auxKey, "vp-dt vp-dt--dim", "start");
      st.aux.forEach((cell, i) => {
        const x = X0 + i * (CW + GAP);
        rects.push({
          k: `a${i}`,
          cls: `vp-cell ${cell.m ? `is-${cell.m}` : ""}`,
          x: f1(x),
          y: f1(ay),
          w: f1(CW),
          h: f1(CH),
        });
        txt(`at${i}`, x + CW / 2, ay + 18, cell.s);
        txt(`ai${i}`, x + CW / 2, ay + CH + 11, String(i), "vp-dt vp-dt--dim");
      });
      for (const p of st.auxPtrs ?? [])
        txt(
          `q${p.at}-${p.label}`,
          X0 + p.at * (CW + GAP) + CW / 2,
          ay + CH + 25,
          p.label,
          "vp-dt vp-dt--ptr",
        );
      y = ay + CH + 34;
    }
  }

  // the chips of the story, one line at the bottom
  const vs = st.vars ?? [];
  if (vs.length) {
    const vy = y + 8;
    vs.forEach((v, i) => {
      const others = vs
        .slice(0, i)
        .reduce((w, o) => w + o.k.length + o.v.length + 6, 0);
      txt(
        `v${i}`,
        X0 + others * 7.2 + 6,
        vy,
        `${v.k} = ${v.v}`,
        "vp-dt vp-dt--var",
        "start",
      );
    });
    y = vy + 8;
  }

  const w =
    Math.max(
      360,
      ...rects.map((r) => Number(r.x) + Number(r.w)),
      ...circles.map((c) => Number(c.cx) + 30),
      ...texts.map((t) =>
        t.anchor === "start"
          ? Number(t.x) + t.s.length * 7.2
          : Number(t.x) + t.s.length * 3.6 + 8,
      ),
    ) + X0;
  return {
    box: `0 0 ${f1(w)} ${f1(y + 6)}`,
    rects,
    lines,
    circles,
    texts,
  };
}

/**
 * The demo every graph carries by default: the solution walked node by node —
 * each knot lights up as its value arrives, the links show how it travelled.
 */
export function flowDemo(nodes: GNode[], edges: GEdge[]): Demo {
  const { vals, errs } = evaluate(nodes, edges);
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs) - 70;
  const minY = Math.min(...ys) - 50;
  const k = Math.min(
    320 / (Math.max(...xs) + 70 - minX),
    110 / (Math.max(...ys) + 50 - minY),
  );
  const at = new Map(
    nodes.map((n) => [
      n.id,
      { x: 24 + (n.x - minX) * k, y: 18 + (n.y - minY) * k },
    ]),
  );
  const scene = (hot: string | null, lit: Set<string>, say: string): Step => ({
    say,
    net: {
      dir: true,
      nodes: nodes.map((n) => ({
        id: n.id,
        s: titleOf(n),
        x: at.get(n.id)!.x,
        y: at.get(n.id)!.y,
        m: n.id === hot ? "hot" : lit.has(n.id) ? "done" : undefined,
      })),
      edges: edges.map((e) => ({
        a: e.from,
        b: e.to,
        m: lit.has(e.from) && lit.has(e.to) ? "done" : undefined,
      })),
    },
  });
  const steps: Step[] = [
    scene(
      null,
      new Set(),
      "the plot, before it runs — press › and watch the values arrive",
    ),
  ];
  const lit = new Set<string>();
  for (const n of [...nodes].sort((a, b) => a.x - b.x || a.y - b.y)) {
    lit.add(n.id);
    const read = errs[n.id] ? `✗ ${errs[n.id]}` : `${vals[n.id] ?? "—"}`;
    steps.push(scene(n.id, lit, `${titleOf(n)} reads ${read}`));
  }
  steps.push(
    scene(null, lit, "every knot has its value — the plot is the program"),
  );
  return { name: "how the graph runs", steps };
}
