// The kit the tasks are built from: the little node and link makers, the
// reader of what an Out would say, and the shapes of task — count, sum, sort,
// pick — every exercise below composes. Pure data in, a start graph and a
// solution graph out.

import { evaluate } from "../../core/engine.ts";
import type { GEdge, GNode } from "../../core/model.ts";
import { type Demo, flowDemo } from "./demo.ts";

export type Item = number | string | Record<string, unknown>;
export interface Graph {
  nodes: GNode[];
  edges: GEdge[];
}

export interface Exercise {
  id: string;
  title: string;
  brief: string;
  hint: string;
  start: Graph;
  sol: Graph;
  expected: string;
  demo: Demo;
  /** a solution built piece by piece, the simple first (when it is set,
      Solution walks instead of dropping the whole scheme at once) */
  build?: BuildStep[];
  /** what the composed Functions answer on a sample, to seed the walkthrough */
  examples?: FnSample[];
}

/** One step of a guided build: step into a Function, take a spare block away,
    place a node, wire it, step back out — with a line of why it is here. */
export interface BuildStep {
  /** double-click into this Function (by id) before adding */
  enter?: string;
  /** write the board back into the Function and come out */
  exit?: boolean;
  /** nodes to take away (the template's spare In, say) */
  remove?: string[];
  /** nodes to place, in order */
  add?: GNode[];
  /** wires to draw once the nodes stand */
  wires?: GEdge[];
  /** why this piece is here */
  why: string;
}

/** What one composed Function answers on a sample: the walkthrough seeds the
    In blocks with these, so every block on the plot shows real numbers. */
export interface FnSample {
  /** the id of the Function */
  fn: string;
  /** one value per In block, in order (a list counts as one value) */
  args: (Item | Item[])[];
}

type Extra = Partial<
  Pick<
    GNode,
    | "value"
    | "text"
    | "expr"
    | "items"
    | "fields"
    | "sep"
    | "delim"
    | "from"
    | "to"
    | "name"
    | "body"
  >
>;

export const at = (
  id: string,
  kind: GNode["kind"],
  x: number,
  y: number,
  extra: Extra = {},
): GNode => ({ id, kind, x, y, ...extra });
export const num = (id: string, value: number, x: number, y: number): GNode =>
  at(id, "num", x, y, { value });
export const listN = (id: string, items: Item[], x: number, y: number): GNode =>
  at(id, "list", x, y, { items });
export const strN = (id: string, text: string, x: number, y: number): GNode =>
  at(id, "str", x, y, { text });
export const objN = (
  id: string,
  fields: [string, string][],
  x: number,
  y: number,
): GNode => at(id, "obj", x, y, { fields: fields.map(([k, v]) => ({ k, v })) });
export const op = (
  id: string,
  kind: GNode["kind"],
  x: number,
  y: number,
  expr?: string,
): GNode => at(id, kind, x, y, expr !== undefined ? { expr } : {});
export const fnN = (id: string, expr: string, x: number, y: number): GNode =>
  at(id, "fn", x, y, { expr });
/** an In block: one input of the function it lives in, by its name */
export const argN = (id: string, name: string, x: number, y: number): GNode =>
  at(id, "arg", x, y, { name });
/** a Function block whose scheme is the body: a whole graph drawn inside it */
export const fnBody = (
  id: string,
  x: number,
  y: number,
  body: Graph,
  name?: string,
): GNode => at(id, "fn", x, y, name ? { body, name } : { body });
/** a Function block still to be composed: it carries only its name */
export const fnBlank = (
  id: string,
  name: string,
  x: number,
  y: number,
): GNode => at(id, "fn", x, y, { name });
/** an Out block: the answer of the board it stands on */
export const out = (id: string, x: number, y: number): GNode =>
  at(id, "out", x, y);
export const e = (
  id: string,
  from: string,
  to: string,
  slot: 0 | 1 | 2 = 0,
): GEdge => ({
  id,
  from,
  to,
  slot,
});
export const g = (nodes: GNode[], edges: GEdge[]): Graph => ({ nodes, edges });

/** What the first Out of a graph reads ("" when it has nothing to show). */
export const shown = (graph: Graph): string => {
  const { vals, errs } = evaluate(graph.nodes, graph.edges);
  const first = graph.nodes
    .filter((n) => n.kind === "out")
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))[0];
  return first && !errs[first.id] ? (vals[first.id] ?? "") : "";
};

export const ex = (
  id: string,
  title: string,
  brief: string,
  hint: string,
  start: Graph,
  sol: Graph,
  demo?: Demo,
  build?: BuildStep[],
  examples?: FnSample[],
): Exercise => ({
  id,
  title,
  brief,
  hint,
  start,
  sol,
  expected: shown(sol),
  demo: demo ?? flowDemo(sol.nodes, sol.edges),
  ...(build ? { build } : {}),
  ...(examples ? { examples } : {}),
});

/** The blank board a Function opens with: two In blocks and an Out. The ids
    are fixed — a build's steps and solutions are written against them. */
export const fnTemplate = (): Graph =>
  g([argN("x", "x", 40, 40), argN("y", "y", 40, 140), out("r", 420, 40)], []);

/** Where a build stands after its first `upto` steps: the plot, and the stack
    of boards it went into. Pure — everything it hands out is a fresh copy. */
export function applySteps(
  start: Graph,
  steps: BuildStep[],
  upto = steps.length,
): {
  nodes: GNode[];
  edges: GEdge[];
  fnPath: { id: string; nodes: GNode[]; edges: GEdge[] }[];
} {
  const deep = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  let nodes = start.nodes.map((n) => deep(n));
  let edges = start.edges.map((ed) => ({ ...ed }));
  const fnPath: { id: string; nodes: GNode[]; edges: GEdge[] }[] = [];
  for (const st of steps.slice(0, upto)) {
    if (st.enter) {
      const fn = nodes.find((n) => n.id === st.enter);
      if (!fn || fn.kind !== "fn")
        throw new Error(
          `the build enters "${st.enter}", and there is no such Function`,
        );
      fnPath.push({ id: fn.id, nodes, edges });
      const body = fn.body ? deep(fn.body) : fnTemplate();
      nodes = body.nodes;
      edges = body.edges;
    }
    if (st.exit) {
      const top = fnPath.pop();
      if (!top)
        throw new Error("the build steps out, and there is no board inside");
      nodes = top.nodes.map((n) =>
        n.id === top.id ? { ...n, body: { nodes, edges } } : n,
      );
      edges = top.edges;
    }
    if (st.remove?.length) {
      nodes = nodes.filter((n) => !st.remove!.includes(n.id));
      edges = edges.filter(
        (ed) => !st.remove!.includes(ed.from) && !st.remove!.includes(ed.to),
      );
    }
    if (st.add?.length) nodes = [...nodes, ...st.add.map((n) => deep(n))];
    if (st.wires?.length)
      edges = [...edges, ...st.wires.map((ed) => ({ ...ed }))];
  }
  return { nodes, edges, fnPath };
}

// ---- the shapes of task: a data node in, a start and a solution out ----

/** columns the pipelines are laid out on; rows every 80 */
const W = 40;
const C1 = 240;
const C2 = 400;
const C3 = 560;
const C4 = 720;
const OX = 880;

export interface Task {
  start: Graph;
  sol: Graph;
}

const wrap = (
  d: GNode,
  rest: GNode[],
  wires: GEdge[],
  oy = 40,
  ox = OX,
): Task => ({
  start: g([d, out("o", ox, oy)], []),
  sol: g([d, ...rest, out("o", ox, oy)], wires),
});

/** the list, straight through — the Out repeats what came in */
export const passT = (d: GNode): Task => wrap(d, [], [e("w1", d.id, "o")]);

/** the sum of every number in the list */
export const sumT = (d: GNode): Task => {
  const su = op("su", "sum", C2, 40);
  return wrap(d, [su], [e("w1", d.id, "su"), e("w2", "su", "o")]);
};

/** how many boxes the list has */
export const lenT = (d: GNode): Task => {
  const m1 = op("m", "map", C1, 40, "1");
  const su = op("su", "sum", C2, 40);
  return wrap(
    d,
    [m1, su],
    [e("w1", d.id, "m"), e("w2", "m", "su"), e("w3", "su", "o")],
  );
};

const countT = (d: GNode, test: string): Task => {
  const f = op("f", "filter", C1, 40, test);
  const m1 = op("m", "map", C2, 40, "1");
  const su = op("su", "sum", C3, 40);
  return wrap(
    d,
    [f, m1, su],
    [
      e("w1", d.id, "f"),
      e("w2", "f", "m"),
      e("w3", "m", "su"),
      e("w4", "su", "o"),
    ],
  );
};

/** count how many pass a test */
export const countGtT = (d: GNode, n: number): Task => countT(d, `(> x ${n})`);
export const countLtT = (d: GNode, n: number): Task => countT(d, `(< x ${n})`);
export const countEqT = (d: GNode, v: number | string): Task =>
  countT(d, typeof v === "number" ? `(= x ${v})` : `(= x "${v}")`);
export const countEvenT = (d: GNode): Task => countT(d, "(= (% x 2) 0)");
export const countOddT = (d: GNode): Task => countT(d, "(not (= (% x 2) 0))");
export const countNegT = (d: GNode): Task => countT(d, "(< x 0)");
export const countLenT = (d: GNode, n: number): Task =>
  countT(d, `(> (len x) ${n})`);

/** add up only what passes a test */
const sumFilterT = (d: GNode, test: string): Task => {
  const f = op("f", "filter", C1, 40, test);
  const su = op("su", "sum", C2, 40);
  return wrap(
    d,
    [f, su],
    [e("w1", d.id, "f"), e("w2", "f", "su"), e("w3", "su", "o")],
  );
};
export const sumGtT = (d: GNode, n: number): Task =>
  sumFilterT(d, `(> x ${n})`);
export const sumEvenT = (d: GNode): Task => sumFilterT(d, "(= (% x 2) 0)");

/** map a body over the list, then add it all up */
export const mapSumT = (d: GNode, body: string): Task => {
  const m = op("m", "map", C1, 40, body);
  const su = op("su", "sum", C2, 40);
  return wrap(
    d,
    [m, su],
    [e("w1", d.id, "m"), e("w2", "m", "su"), e("w3", "su", "o")],
  );
};
export const sumSqT = (d: GNode): Task => mapSumT(d, "(* x x)");
export const sumAbsT = (d: GNode): Task => mapSumT(d, "(abs x)");

/** the average: two sums, one division */
export const avgT = (d: GNode): Task => {
  const cm = op("cm", "map", C1, 200, "1");
  const cnt = op("cnt", "sum", C2, 200);
  const tot = op("tot", "sum", C2, 40);
  const dv = op("dv", "div", C3, 120);
  return wrap(
    d,
    [cm, cnt, tot, dv],
    [
      e("w1", d.id, "cm"),
      e("w2", "cm", "cnt"),
      e("w3", d.id, "tot"),
      e("w4", "tot", "dv", 0),
      e("w5", "cnt", "dv", 1),
      e("w6", "dv", "o"),
    ],
    120,
  );
};

/** clamp every number into [lo, hi] */
export const clampT = (d: GNode, lo: number, hi: number): Task => {
  const m = op("m", "map", C1, 40, `(min (max x ${lo}) ${hi})`);
  return wrap(d, [m], [e("w1", d.id, "m"), e("w2", "m", "o")]);
};

/** the list, mapped */
export const mapT = (d: GNode, body: string): Task => {
  const m = op("m", "map", C1, 40, body);
  return wrap(d, [m], [e("w1", d.id, "m"), e("w2", "m", "o")]);
};

/** the list, sorted (an order expression, or none for small to big) */
export const sortT = (d: GNode, expr?: string): Task => {
  const so = op("so", "sort", C1, 40, expr);
  return wrap(d, [so], [e("w1", d.id, "so"), e("w2", "so", "o")]);
};

const extremeT = (d: GNode, expr?: string): Task => {
  const so = op("so", "sort", C1, 40, expr);
  const sl = at("sl", "slice", C2, 40, { from: "0", to: "1" });
  const jn = at("jn", "join", C3, 40, { sep: "," });
  return wrap(
    d,
    [so, sl, jn],
    [
      e("w1", d.id, "so"),
      e("w2", "so", "sl"),
      e("w3", "sl", "jn"),
      e("w4", "jn", "o"),
    ],
  );
};
/** the biggest number: sort big to small, keep the first */
export const maxT = (d: GNode): Task => extremeT(d, "(- b a)");
/** the smallest number: sort small to big, keep the first */
export const minT = (d: GNode): Task => extremeT(d);

/** the first n numbers, added up */
export const takeSumT = (d: GNode, n: number): Task => {
  const sl = at("sl", "slice", C1, 40, { from: "0", to: String(n) });
  const su = op("su", "sum", C2, 40);
  return wrap(
    d,
    [sl, su],
    [e("w1", d.id, "sl"), e("w2", "sl", "su"), e("w3", "su", "o")],
  );
};

/** the last two, shown together */
export const lastTwoT = (d: GNode): Task => {
  const sl = at("sl", "slice", C1, 40, { from: "-2" });
  const jn = at("jn", "join", C2, 40, { sep: "," });
  return wrap(
    d,
    [sl, jn],
    [e("w1", d.id, "sl"), e("w2", "sl", "jn"), e("w3", "jn", "o")],
  );
};

/** the sum of the n smallest (sort, keep n, add) */
export const sortTakeSumT = (d: GNode, n: number): Task => {
  const so = op("so", "sort", C1, 40);
  const sl = at("sl", "slice", C2, 40, { from: "0", to: String(n) });
  const su = op("su", "sum", C3, 40);
  return wrap(
    d,
    [so, sl, su],
    [
      e("w1", d.id, "so"),
      e("w2", "so", "sl"),
      e("w3", "sl", "su"),
      e("w4", "su", "o"),
    ],
  );
};

/** a word, cut into letters, each letter counted — its length */
export const strLenT = (d: GNode): Task => {
  const sp = at("sp", "split", C1, 40, { delim: "" });
  const m1 = op("m", "map", C2, 40, "1");
  const su = op("su", "sum", C3, 40);
  return wrap(
    d,
    [sp, m1, su],
    [
      e("w1", d.id, "sp"),
      e("w2", "sp", "m"),
      e("w3", "m", "su"),
      e("w4", "su", "o"),
    ],
  );
};

/** a word, cut on spaces, the pieces counted — how many words */
export const wordsT = (d: GNode): Task => {
  const sp = at("sp", "split", C1, 40, { delim: " " });
  const m1 = op("m", "map", C2, 40, "1");
  const su = op("su", "sum", C3, 40);
  return wrap(
    d,
    [sp, m1, su],
    [
      e("w1", d.id, "sp"),
      e("w2", "sp", "m"),
      e("w3", "m", "su"),
      e("w4", "su", "o"),
    ],
  );
};

/** the vowels of a word, counted */
export const vowelsT = (d: GNode): Task => {
  const sp = at("sp", "split", C1, 40, { delim: "" });
  const f = op(
    "f",
    "filter",
    C2,
    40,
    `(or (= x "a") (= x "e") (= x "i") (= x "o") (= x "u"))`,
  );
  const m1 = op("m", "map", C3, 40, "1");
  const su = op("su", "sum", C4, 40);
  const t = wrap(
    d,
    [sp, f, m1, su],
    [
      e("w1", d.id, "sp"),
      e("w2", "sp", "f"),
      e("w3", "f", "m"),
      e("w4", "m", "su"),
      e("w5", "su", "o"),
    ],
    40,
    1000,
  );
  return t;
};

/** one key of a list of objects, added up */
export const getSumT = (d: GNode, key: string): Task => {
  const m = op("m", "map", C1, 40, `(get x "${key}")`);
  const su = op("su", "sum", C2, 40);
  return wrap(
    d,
    [m, su],
    [e("w1", d.id, "m"), e("w2", "m", "su"), e("w3", "su", "o")],
  );
};

/** one key of a list of objects, joined into words */
export const getJoinT = (d: GNode, key: string, sep = ", "): Task => {
  const m = op("m", "map", C1, 40, `(get x "${key}")`);
  const jn = at("jn", "join", C2, 40, { sep });
  return wrap(
    d,
    [m, jn],
    [e("w1", d.id, "m"), e("w2", "m", "jn"), e("w3", "jn", "o")],
  );
};

/** how many objects carry a key with a given value */
export const getCountT = (
  d: GNode,
  key: string,
  want: string | number,
): Task => {
  const lit = typeof want === "number" ? String(want) : `"${want}"`;
  const f = op("f", "filter", C1, 40, `(= (get x "${key}") ${lit})`);
  const m1 = op("m", "map", C2, 40, "1");
  const su = op("su", "sum", C3, 40);
  return wrap(
    d,
    [f, m1, su],
    [
      e("w1", d.id, "f"),
      e("w2", "f", "m"),
      e("w3", "m", "su"),
      e("w4", "su", "o"),
    ],
  );
};

/** the total of every degree in the list, halved — the number of wires */
export const edgesT = (d: GNode): Task => {
  const su = op("su", "sum", C1, 40);
  const dv = op("dv", "div", C2, 40);
  const two = num("two", 2, W, 120);
  return {
    start: g([d, two, out("o", OX, 40)], []),
    sol: g(
      [d, two, su, dv, out("o", OX, 40)],
      [
        e("w1", d.id, "su"),
        e("w2", "su", "dv", 0),
        e("w3", "two", "dv", 1),
        e("w4", "dv", "o"),
      ],
    ),
  };
};

/** does the object carry a key? (the object rides alone in a list) */
export const hasKeyT = (fields: [string, string][], k: string): Task => {
  const d = listN("d", [Object.fromEntries(fields)], W, 40);
  const f = op("f", "filter", C1, 40, `(has x "${k}")`);
  const m1 = op("m", "map", C2, 40, "1");
  const su = op("su", "sum", C3, 40);
  return {
    start: g([d, out("o", OX, 40)], []),
    sol: g(
      [d, f, m1, su, out("o", OX, 40)],
      [
        e("w1", d.id, "f"),
        e("w2", "f", "m"),
        e("w3", "m", "su"),
        e("w4", "su", "o"),
      ],
    ),
  };
};

/** how many keys the object holds */
export const keysCountT = (fields: [string, string][]): Task => {
  const d = listN("d", [Object.fromEntries(fields)], W, 40);
  const m = op("m", "map", C1, 40, "(len x)");
  return {
    start: g([d, out("o", OX, 40)], []),
    sol: g([d, m, out("o", OX, 40)], [e("w1", d.id, "m"), e("w2", "m", "o")]),
  };
};

/** every word reversed, glued together */
export const revJoinT = (words: string[]): Task => {
  const d = listN("d", words, W, 40);
  const m = op("m", "map", C1, 40, "(rev x)");
  const jn = at("jn", "join", C2, 40, { sep: "" });
  return {
    start: g([d, out("o", OX, 40)], []),
    sol: g(
      [d, m, jn, out("o", OX, 40)],
      [e("w1", d.id, "m"), e("w2", "m", "jn"), e("w3", "jn", "o")],
    ),
  };
};

/** a function of two inputs, called once */
export const fnApplyT = (a: number, b: number, body: string): Task => {
  const na = num("a", a, W, 40);
  const nb = num("b", b, W, 120);
  const f = fnN("f", body, C1, 40);
  const c = op("c", "call", C2, 40);
  return {
    start: g([na, nb, out("o", OX, 40)], []),
    sol: g(
      [na, nb, f, c, out("o", OX, 40)],
      [
        e("w1", "f", "c", 0),
        e("w2", "a", "c", 1),
        e("w3", "b", "c", 2),
        e("w4", "c", "o"),
      ],
    ),
  };
};

/** a function of one input, called once */
export const fnOneT = (a: number, body: string): Task => {
  const na = num("a", a, W, 40);
  const f = fnN("f", body, C1, 40);
  const c = op("c", "call", C2, 40);
  return {
    start: g([na, out("o", OX, 40)], []),
    sol: g(
      [na, f, c, out("o", OX, 40)],
      [e("w1", "f", "c", 0), e("w2", "a", "c", 1), e("w3", "c", "o")],
    ),
  };
};

/** a function with one input baked in: y is wired, x stays free */
export const fnCurryT = (a: number, y: number, body: string): Task => {
  const na = num("a", a, W, 40);
  const yv = num("yv", y, W, 200);
  const f = fnN("f", body, C1, 120);
  const c = op("c", "call", C2, 120);
  return {
    start: g([na, yv, out("o", OX, 120)], []),
    sol: g(
      [na, yv, f, c, out("o", OX, 120)],
      [
        e("w1", "f", "c", 0),
        e("w2", "a", "c", 1),
        e("w3", "yv", "f", 1),
        e("w4", "c", "o"),
      ],
    ),
  };
};

/** a number, squared by its own function */
export const numSqT = (a: number): Task => fnOneT(a, "(* x x)");
