// The graph: nodes and the links between them. What each kind of node is (its
// ports, its size on the plot, the expression it holds), and the pure edits —
// add, move, remove, connect. Nothing here touches the DOM; the app, the plot
// and the program all read this.

export type Kind =
  | "num"
  | "str"
  | "list"
  | "obj"
  | "add"
  | "sub"
  | "mul"
  | "div"
  | "mod"
  | "min"
  | "max"
  | "map"
  | "filter"
  | "flat"
  | "sort"
  | "fold"
  | "repeat"
  | "item"
  | "put"
  | "take"
  | "cat"
  | "len"
  | "sum"
  | "join"
  | "if"
  | "switch"
  | "gt"
  | "lt"
  | "eq"
  | "and"
  | "or"
  | "not"
  | "split"
  | "slice"
  | "fn"
  | "call"
  | "arg"
  | "out";

/** What a port carries. An input may also take `any` of them. */
export type PortType = "num" | "list" | "text" | "obj" | "func" | "any";

/** The kind of value a Function's input takes. */
export type FnType = "any" | "num" | "str" | "list" | "obj";

/** One input of a Function: its name, the kind it takes, an example answer. */
export interface FnParam {
  name: string;
  type: FnType;
  /** the sample the body shows while the function is composed, as words */
  ex: string;
}

/** What an example's words mean: the sorts of value the plot carries. */
export type ExampleValue =
  | number
  | string
  | boolean
  | (number | string | Record<string, unknown>)[]
  | Record<string, unknown>;

export interface GNode {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  /** the number a `num` starts from */
  value?: number;
  /** the items of a `list`: numbers, words, objects */
  items?: (number | string | Record<string, unknown>)[];
  /** the body of a `map`/`filter` (over `x`) or of a `sort` (over `a` and `b`); empty: the sensible default */
  expr?: string;
  /** the words of a `str` */
  text?: string;
  /** the fields of an `obj`, in the order they show */
  fields?: { k: string; v: string }[];
  /** `join` glues its list with this */
  sep?: string;
  /** `split` cuts its text at this */
  delim?: string;
  /** the window of a `slice` (numbers as words; empty `to`: to the end) */
  from?: string;
  to?: string;
  /** the name of an `arg` — one input of the function it lives in (x or y) */
  name?: string;
  /** the scheme a `fn` is composed of: arg nodes for its inputs, an Out for
      its answer, and the small blocks between — when present it wins over expr */
  body?: { nodes: GNode[]; edges: GEdge[] };
  /** the frame of a `fn` opened on the plot: on, its body stands on the plot
      in a dotted rectangle at its true size; w and h ride only in saved
      graphs — the frame on the plot sizes itself to its scheme */
  pv?: { on: boolean; w: number; h: number };
  /** the inputs of a `fn`, as declared: the kind of value each takes, and
      the example it answers with while the function is being composed */
  params?: FnParam[];
}

export interface GEdge {
  id: string;
  /** the node whose output feeds the link */
  from: string;
  /** the node that takes it, and which input (0, 1 or 2) it feeds */
  to: string;
  slot: 0 | 1 | 2;
}

export interface Spec {
  title: string;
  group: "value" | "math" | "pipeline" | "logic" | "text" | "func" | "show";
  ins: { name: string; type: PortType }[];
  /** the one output, or null for the Out (it shows, it does not give) */
  out: { name: string; type: PortType } | null;
  w: number;
  h: number;
  /** the expression a pipeline holds: its label, the names it may use, a hint */
  expr?: { label: string; names: string; hint: string };
}

const MATH: Spec = {
  title: "",
  group: "math",
  ins: [
    { name: "a", type: "num" },
    { name: "b", type: "num" },
  ],
  out: { name: "n", type: "num" },
  w: 124,
  h: 64,
};
const math = (title: string): Spec => ({ ...MATH, title });

const PIPE: Spec = {
  title: "",
  group: "pipeline",
  ins: [{ name: "xs", type: "list" }],
  out: { name: "ys", type: "list" },
  w: 124,
  h: 64,
  expr: { label: "", names: "", hint: "" },
};
const pipe = (
  title: string,
  label: string,
  names: string,
  hint: string,
): Spec => ({ ...PIPE, title, expr: { label, names, hint } });

/** `if` and `switch`: a condition picks between a and b (any kind goes through). */
const LOGIC: Spec = {
  title: "",
  group: "logic",
  ins: [
    { name: "cond", type: "num" },
    { name: "a", type: "any" },
    { name: "b", type: "any" },
  ],
  out: { name: "v", type: "any" },
  w: 124,
  h: 76,
};
const logic = (title: string): Spec => ({ ...LOGIC, title });

/** a comparison: two numbers, a yes/no out */
const math2 = (title: string): Spec => ({
  ...MATH,
  title,
  group: "logic",
  out: { name: "v", type: "num" },
});

/** and / or: two conditions, one answer */
const logic2 = (title: string): Spec => ({
  ...MATH,
  title,
  group: "logic",
  out: { name: "v", type: "num" },
});

export const SPECS: Record<Kind, Spec> = {
  // every block wears one width: wide enough that an answer line (17 characters
  // of the 10.5px monospace row, ≈118px) stays inside any box; an array and the
  // Out grow further when what they hold asks for it
  num: {
    title: "Number",
    group: "value",
    ins: [],
    out: { name: "n", type: "num" },
    w: 124,
    h: 46,
  },
  str: {
    title: "String",
    group: "value",
    ins: [],
    out: { name: "t", type: "text" },
    w: 124,
    h: 46,
  },
  list: {
    title: "Array",
    group: "value",
    // the cells it holds, plus two wire ports: a list built mid-flight
    ins: [
      { name: "a", type: "any" },
      { name: "b", type: "any" },
    ],
    out: { name: "xs", type: "list" },
    w: 124,
    h: 56,
  },
  obj: {
    title: "Object",
    group: "value",
    ins: [],
    out: { name: "o", type: "obj" },
    w: 124,
    h: 46,
  },
  add: math("+"),
  sub: math("−"),
  mul: math("×"),
  div: math("÷"),
  mod: math("mod"),
  min: math("min"),
  max: math("max"),
  map: {
    ...pipe(
      "map",
      "each x",
      "x",
      "a lisp call over x, e.g. (* x 10) — or wire a Function into f",
    ),
    ins: [
      { name: "xs", type: "list" },
      { name: "f", type: "func" },
    ],
  },
  filter: {
    ...pipe(
      "filter",
      "keep x if",
      "x",
      "a test over x, e.g. (> x 2) — or wire a Function into f",
    ),
    ins: [
      { name: "xs", type: "list" },
      { name: "f", type: "func" },
    ],
  },
  flat: {
    ...pipe(
      "flatMap",
      "each x gives",
      "x",
      "a call over x giving a list, e.g. (list x x) — the lists are flattened",
    ),
    ins: [
      { name: "xs", type: "list" },
      { name: "f", type: "func" },
    ],
  },
  sort: pipe(
    "sort",
    "order by (a b)",
    "a, b",
    "optional: a call over a and b, smaller first — empty: smallest first",
  ),
  fold: {
    ...pipe(
      "fold",
      "fold xs into",
      "acc, x",
      "a call over acc and x, e.g. (+ acc x) — or wire a Function into f",
    ),
    ins: [
      { name: "xs", type: "list" },
      { name: "first", type: "any" },
      { name: "f", type: "func" },
    ],
    out: { name: "v", type: "any" },
  },
  repeat: {
    ...pipe(
      "repeat",
      "n times, v becomes",
      "v",
      "a call over v, e.g. (fold v (list) …) — or wire a Function into f",
    ),
    ins: [
      { name: "v", type: "any" },
      { name: "n", type: "num" },
      { name: "f", type: "func" },
    ],
    out: { name: "ys", type: "any" },
  },
  take: {
    title: "take",
    group: "pipeline",
    ins: [
      { name: "xs", type: "list" },
      { name: "n", type: "num" },
    ],
    out: { name: "ys", type: "list" },
    w: 124,
    h: 46,
  },
  cat: {
    title: "cat",
    group: "pipeline",
    ins: [
      { name: "a", type: "list" },
      { name: "b", type: "list" },
    ],
    out: { name: "ys", type: "list" },
    w: 124,
    h: 46,
  },
  item: {
    title: "item",
    group: "pipeline",
    ins: [
      { name: "xs", type: "list" },
      { name: "i", type: "num" },
    ],
    out: { name: "v", type: "any" },
    w: 124,
    h: 46,
  },
  put: {
    title: "put",
    group: "pipeline",
    ins: [
      { name: "xs", type: "list" },
      { name: "i", type: "num" },
      { name: "v", type: "any" },
    ],
    out: { name: "ys", type: "list" },
    w: 124,
    h: 64,
  },
  len: {
    title: "len",
    group: "pipeline",
    ins: [{ name: "xs", type: "list" }],
    out: { name: "n", type: "num" },
    w: 124,
    h: 46,
  },
  sum: {
    title: "sum",
    group: "pipeline",
    ins: [{ name: "xs", type: "list" }],
    out: { name: "n", type: "num" },
    w: 124,
    h: 46,
  },
  join: {
    title: "join",
    group: "text",
    ins: [{ name: "xs", type: "list" }],
    out: { name: "t", type: "text" },
    w: 124,
    h: 46,
  },
  if: logic("if"),
  switch: logic("switch"),
  gt: math2(">"),
  lt: math2("<"),
  eq: math2("="),
  and: logic2("and"),
  or: logic2("or"),
  not: {
    title: "not",
    group: "logic",
    ins: [{ name: "a", type: "num" }],
    out: { name: "v", type: "num" },
    w: 124,
    h: 64,
  },
  fn: {
    title: "Function",
    group: "func",
    ins: [
      { name: "x", type: "any" },
      { name: "y", type: "any" },
    ],
    out: { name: "f", type: "func" },
    w: 124,
    h: 64,
    expr: {
      label: "body of x y",
      names: "x, y",
      hint: "e.g. (+ x y): a call over elements — leave x or y free, the free names are the function's inputs",
    },
  },
  call: {
    title: "Call",
    group: "func",
    ins: [
      { name: "f", type: "func" },
      { name: "a", type: "any" },
      { name: "b", type: "any" },
    ],
    out: { name: "v", type: "any" },
    w: 124,
    h: 76,
  },
  arg: {
    title: "in",
    group: "func",
    ins: [],
    out: { name: "v", type: "any" },
    w: 124,
    h: 40,
  },
  split: {
    title: "split",
    group: "text",
    ins: [{ name: "t", type: "text" }],
    out: { name: "xs", type: "list" },
    w: 124,
    h: 46,
  },
  slice: {
    title: "slice",
    group: "text",
    ins: [{ name: "x", type: "any" }],
    out: { name: "v", type: "any" },
    w: 124,
    h: 46,
  },
  out: {
    title: "Out",
    group: "show",
    ins: [{ name: "v", type: "any" }],
    out: null,
    w: 124,
    h: 46,
  },
};

/** A button of the palette. */
export interface PaletteItem {
  k: Kind;
  label: string;
  hint: string;
}

/** The panel's library, folded into categories. */
export const CATEGORIES: { name: string; items: PaletteItem[] }[] = [
  {
    name: "Input",
    items: [
      { k: "num", label: "Number", hint: "a number" },
      { k: "str", label: "String", hint: "a piece of text" },
      { k: "list", label: "Array", hint: "numbers and words, in cells" },
      { k: "obj", label: "Object", hint: "keys and values" },
    ],
  },
  {
    name: "Math",
    items: [
      { k: "add", label: "+", hint: "a + b" },
      { k: "sub", label: "−", hint: "a − b" },
      { k: "mul", label: "×", hint: "a × b" },
      { k: "div", label: "÷", hint: "a ÷ b" },
      { k: "mod", label: "mod", hint: "the rest of a ÷ b" },
      { k: "min", label: "min", hint: "the smaller of a and b" },
      { k: "max", label: "max", hint: "the larger of a and b" },
    ],
  },
  {
    name: "Iterators",
    items: [
      { k: "map", label: "map", hint: "call something on every item" },
      { k: "filter", label: "filter", hint: "keep the items that pass" },
      { k: "flat", label: "flatMap", hint: "map, then flatten the lists" },
      {
        k: "fold",
        label: "fold",
        hint: "walks the list, carrying an accumulator",
      },
      {
        k: "repeat",
        label: "repeat",
        hint: "applies its body to v, n times over",
      },
      { k: "item", label: "item", hint: "the box of a list at i" },
      { k: "put", label: "put", hint: "a copy of the list with box i changed" },
      { k: "take", label: "take", hint: "the first n boxes of a list" },
      { k: "cat", label: "cat", hint: "two lists, glued end to end" },
      { k: "len", label: "len", hint: "how many boxes a list has" },
      { k: "sum", label: "sum", hint: "adds every item of a list" },
      {
        k: "join",
        label: "join",
        hint: "glues a list of text with a separator",
      },
    ],
  },
  {
    name: "Functions",
    items: [
      {
        k: "fn",
        label: "Function",
        hint: "a function you compose: double-click it and build its scheme of small blocks",
      },
      {
        k: "call",
        label: "Call",
        hint: "applies a function to its arguments",
      },
      {
        k: "arg",
        label: "In",
        hint: "an input of the function it lives in — x, then y",
      },
    ],
  },
  {
    name: "Conditions",
    items: [
      { k: "if", label: "if", hint: "cond ≠ 0 gives a, else b" },
      { k: "switch", label: "switch", hint: "cond 0 gives a, anything else b" },
      { k: "gt", label: ">", hint: "is a bigger than b" },
      { k: "lt", label: "<", hint: "is a smaller than b" },
      { k: "eq", label: "=", hint: "are a and b the same" },
      { k: "and", label: "and", hint: "true when both a and b are" },
      { k: "or", label: "or", hint: "true when a or b is" },
      { k: "not", label: "not", hint: "flips a yes/no" },
    ],
  },
  {
    name: "Text",
    items: [
      {
        k: "split",
        label: "split",
        hint: "cuts text at a delimiter into a list",
      },
      { k: "slice", label: "slice", hint: "a window of text or of a list" },
    ],
  },
  {
    name: "Show",
    items: [{ k: "out", label: "Out", hint: "see the result here" }],
  },
];

// ---- the plot's geometry ----

/** A cell of an array node: its size, the gaps, and how many show on the plot. */
export const CELL = { w: 26, h: 16, gap: 3, max: 5 };

/** The frame of a Function opened on the plot: how far it hangs under the
    block, and the size it first carries in a saved graph (the frame on the
    plot sizes itself to its scheme). */
export const PV = { gap: 16, defW: 340, defH: 240 };

/** How the Out shows its answer: the marks are a monospace 11px, so one is so
    wide; the answer wraps to rows, and the box grows to hold them. */
export const OUT_VIEW = {
  /** the text's inset from the box, on both sides */
  pad: 11,
  /** how wide one mark of the answer draws, with a little air (px) */
  charW: 6.8,
  /** the height of a row of the answer, and the first row from the top */
  lineH: 13,
  y0: 34,
  /** the widest the box draws, and the rows it holds before the dots */
  maxW: 300,
  maxLines: 4,
};

/** The answer wrapped to rows that fit: a row breaks after a comma when one is
    near (a cut inside a number reads badly), and the last row carries the
    dots — closed, when the answer is a list. */
export function wrapVal(s: string, fit: number, maxLines: number): string[] {
  if (!s) return [];
  const rows: string[] = [];
  let rest = s;
  while (rest.length > fit && rows.length < maxLines - 1) {
    // a break after a comma reads better than one inside a number
    const at = rest.slice(0, fit + 1).lastIndexOf(", ");
    const cut = at > Math.floor(fit / 2) && at + 2 <= fit ? at + 2 : fit;
    rows.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest.length > fit) {
    // the dots take room of their own: the head is cut so the row still fits
    const room = s.endsWith("]") ? 4 : 1;
    const cap = Math.max(fit - room, 4);
    const at = rest.slice(0, cap + 1).lastIndexOf(", ");
    const cut = at > Math.floor(cap / 2) ? at : cap;
    const head = rest.slice(0, cut).trimEnd();
    rows.push(s.endsWith("]") ? `${head}, …]` : `${head}…`);
  } else {
    rows.push(rest);
  }
  return rows;
}

/** The rows the Out draws: its answer, wrapped to the box it was given. */
export const outLines = (val: string, w: number): string[] =>
  wrapVal(
    val,
    Math.max(4, Math.floor((w - OUT_VIEW.pad * 2) / OUT_VIEW.charW)),
    OUT_VIEW.maxLines,
  );

/** How wide a node stands: an array grows to hold its cells in one row; the
    Out grows to hold its answer (it wears no out port, so no link moves). */
export function nodeW(n: GNode, val = ""): number {
  const spec = SPECS[n.kind];
  if (n.kind === "list" && n.items?.length) {
    const slots =
      Math.min(n.items.length, CELL.max) + (n.items.length > CELL.max ? 1 : 0);
    return Math.max(spec.w, 13 + slots * (CELL.w + CELL.gap));
  }
  if (n.kind === "out" && val)
    return Math.max(
      spec.w,
      Math.min(
        Math.ceil(OUT_VIEW.pad * 2 + val.length * OUT_VIEW.charW),
        OUT_VIEW.maxW,
      ),
    );
  return spec.w;
}

/** How tall a node stands: an object's rows grow it, the Out wraps its answer
    to rows (an array stays one row). */
export function nodeH(n: GNode, val = ""): number {
  const spec = SPECS[n.kind];
  if (n.kind === "obj" && n.fields?.length)
    return Math.max(spec.h, 26 + n.fields.length * 14 + 4);
  if (n.kind === "out" && val) {
    const lines = outLines(val, nodeW(n, val)).length;
    if (lines > 1)
      return Math.max(spec.h, OUT_VIEW.y0 + lines * OUT_VIEW.lineH + 5);
  }
  return spec.h;
}

/** The y of each input within the node (its port sits on the left edge). */
export const IN_Y = [20, 40, 58];
export const OUT_Y = 20;

export const inAt = (n: GNode, slot: 0 | 1 | 2): { x: number; y: number } => ({
  x: n.x,
  y: n.y + IN_Y[slot],
});
export const outAt = (n: GNode): { x: number; y: number } => ({
  x: n.x + nodeW(n),
  y: n.y + OUT_Y,
});

// ---- ids ----

export const nextId = (things: { id: string }[], head: string): string => {
  let n = 1;
  for (const t of things) {
    const m = /^([a-z]+)(\d+)$/.exec(t.id);
    if (m && m[1] === head) n = Math.max(n, Number(m[2]) + 1);
  }
  return `${head}${n}`;
};

// ---- edits (pure: new arrays, the old ones untouched) ----

export const titleOf = (n: GNode): string =>
  (n.kind === "arg" || n.kind === "fn") && n.name
    ? n.name
    : SPECS[n.kind].title;

/** The word for what a block is, as the inspector shows it small at its top:
    values keep their names, the small signs are operators (in lisp they are
    functions too), the named blocks are functions. */
const TYPE_OF: Record<Kind, string> = {
  num: "number",
  str: "text",
  list: "array",
  obj: "object",
  add: "operator",
  sub: "operator",
  mul: "operator",
  div: "operator",
  mod: "operator",
  min: "operator",
  max: "operator",
  map: "function",
  filter: "function",
  flat: "function",
  sort: "function",
  fold: "function",
  repeat: "function",
  item: "function",
  put: "function",
  take: "function",
  cat: "function",
  len: "function",
  sum: "function",
  join: "function",
  if: "condition",
  switch: "condition",
  gt: "operator",
  lt: "operator",
  eq: "operator",
  and: "operator",
  or: "operator",
  not: "operator",
  split: "function",
  slice: "function",
  fn: "function",
  call: "call",
  arg: "input",
  out: "output",
};
export const typeOf = (k: Kind): string => TYPE_OF[k];

export function addNode(
  nodes: GNode[],
  kind: Kind,
  x: number,
  y: number,
): { nodes: GNode[]; id: string } {
  const node: GNode = {
    id: nextId(nodes, "n"),
    kind,
    x: Math.round(x),
    y: Math.round(y),
  };
  if (kind === "num") node.value = 1;
  if (kind === "list") node.items = [1, 2, 3];
  if (kind === "str") node.text = "hello";
  if (kind === "obj") node.fields = [{ k: "a", v: "1" }];
  if (kind === "map") node.expr = "(* x 10)";
  if (kind === "filter") node.expr = "(> x 1)";
  if (kind === "flat") node.expr = "(list x x)";
  if (kind === "fold") node.expr = "(+ acc x)";
  if (kind === "repeat") node.expr = "v";
  if (kind === "fn") {
    node.expr = "(* x 2)";
    // a name of its own, so a composed function can be told apart on the plot
    const n = nodes.filter(
      (m) => m.kind === "fn" && /^fn \d+$/.test(m.name ?? ""),
    ).length;
    node.name = `fn ${n + 1}`;
  }
  if (kind === "join") node.sep = ",";
  if (kind === "split") node.delim = ",";
  if (kind === "slice") node.from = "0";
  if (kind === "arg")
    node.name = nodes.some((n) => n.kind === "arg" && n.name === "x")
      ? "y"
      : "x";
  // a sort starts with the default order (no expression)
  return { nodes: [...nodes, node], id: node.id };
}

export function removeNode(
  nodes: GNode[],
  edges: GEdge[],
  id: string,
): { nodes: GNode[]; edges: GEdge[] } {
  return {
    nodes: nodes.filter((n) => n.id !== id),
    edges: edges.filter((e) => e.from !== id && e.to !== id),
  };
}

export function moveNode(
  nodes: GNode[],
  id: string,
  x: number,
  y: number,
): GNode[] {
  return nodes.map((n) =>
    n.id === id ? { ...n, x: Math.round(x), y: Math.round(y) } : n,
  );
}

export function setParams(
  nodes: GNode[],
  id: string,
  patch: Partial<
    Pick<
      GNode,
      | "value"
      | "items"
      | "fields"
      | "expr"
      | "text"
      | "sep"
      | "delim"
      | "from"
      | "to"
      | "params"
    >
  >,
): GNode[] {
  return nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
}

/** The inputs of a Function, as declared: the kinds set in the inspector —
    or, when none were set, its In blocks (else plain x and y) as "any". */
export function fnParamsOf(n: GNode): FnParam[] {
  if (n.params?.length) return n.params;
  const args = (n.body?.nodes ?? []).filter((b) => b.kind === "arg" && b.name);
  if (args.length)
    return args.map(
      (a): FnParam => ({ name: a.name ?? "x", type: "any", ex: "" }),
    );
  return SPECS.fn.ins.map(
    (i): FnParam => ({ name: i.name, type: "any", ex: "" }),
  );
}

/** The words of an example become the value of the kind it declares — or
    null when they do not parse (the input just stays empty). */
export function parseExample(p: FnParam): ExampleValue | null {
  const raw = p.ex.trim();
  if (!raw) return null;
  if (p.type === "num") {
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  }
  if (p.type === "str") {
    const q = raw.match(/^"(.*)"$/s);
    return q ? q[1]! : raw;
  }
  if (p.type === "list" || p.type === "obj") {
    let v: unknown;
    try {
      v = JSON.parse(raw);
    } catch {
      return null;
    }
    if (p.type === "list") return Array.isArray(v) ? (v as ExampleValue) : null;
    return v !== null && typeof v === "object" && !Array.isArray(v)
      ? (v as ExampleValue)
      : null;
  }
  // any: JSON first, then a number, then the words as they are
  try {
    return JSON.parse(raw) as ExampleValue;
  } catch {
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
}

/** The signature a Function block wears once kinds are declared: "(x num y)".
    Nothing declared — nothing shown, the block keeps its plain "x, y". */
export function fnSigOf(n: GNode): string {
  const ps = n.params;
  if (!ps?.length || ps.every((p) => p.type === "any")) return "";
  return `(${ps
    .map((p) => (p.type === "any" ? p.name : `${p.name} ${p.type}`))
    .join(" ")})`;
}

/** Would a link from `start` reach `goal`? (so a new link back makes a loop) */
export function reaches(edges: GEdge[], start: string, goal: string): boolean {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    const list = next.get(e.from) ?? [];
    list.push(e.to);
    next.set(e.from, list);
  }
  const seen = new Set<string>([start]);
  const queue = [start];
  while (queue.length) {
    const at = queue.pop()!;
    if (at === goal) return true;
    for (const to of next.get(at) ?? [])
      if (!seen.has(to)) {
        seen.add(to);
        queue.push(to);
      }
  }
  return false;
}

/**
 * Links the output of `from` to the input `slot` of `to`; the input's old link
 * is replaced. A link that would not fit (a list into a number) or would go in
 * a circle is refused — with the words to show.
 */
export function connect(
  nodes: GNode[],
  edges: GEdge[],
  from: string,
  to: string,
  slot: 0 | 1 | 2,
): { edges: GEdge[] } | { error: string } {
  const a = nodes.find((n) => n.id === from);
  const b = nodes.find((n) => n.id === to);
  if (!a || !b) return { error: "Those nodes are gone." };
  if (a.id === b.id) return { error: "A node cannot feed itself." };
  if (!SPECS[a.kind].out) return { error: `${titleOf(a)} has no output.` };
  if (slot >= SPECS[b.kind].ins.length)
    return { error: `${titleOf(b)} has no such input.` };
  // the Out and the `any` inputs take anything; `any` outputs give anything
  const want = SPECS[b.kind].ins[slot]!.type;
  const have = SPECS[a.kind].out!.type;
  if (want !== "any" && have !== "any" && want !== have)
    return {
      error: `A ${
        have === "num"
          ? "number"
          : have === "text"
            ? "piece of text"
            : have === "obj"
              ? "n object"
              : have === "func"
                ? " function"
                : "list"
      } does not fit a ${
        want === "num"
          ? "number"
          : want === "text"
            ? "text"
            : want === "obj"
              ? "n object"
              : want === "func"
                ? " function"
                : "list"
      } input.`,
    };
  if (reaches(edges, b.id, a.id))
    return { error: "That link would go in a circle." };
  const kept = edges.filter(
    (e) =>
      !(e.to === to && e.slot === slot) && e.id !== `${from}>${to}:${slot}`,
  );
  const id = `${from}>${to}:${slot}`;
  return { edges: [...kept, { id, from, to, slot }] };
}

export function disconnect(edges: GEdge[], id: string): GEdge[] {
  return edges.filter((e) => e.id !== id);
}

/** One item as it is typed: "3" is 3, words are words, "quoted" keeps its gaps. */
export function parseItem(text: string): number | string {
  const t = text.trim();
  if (
    t.length > 1 &&
    ((t.startsWith('"') && t.endsWith('"')) ||
      (t.startsWith("'") && t.endsWith("'")))
  ) {
    try {
      return JSON.parse(t) as string;
    } catch {
      return t.slice(1, -1);
    }
  }
  const n = Number(t);
  return t !== "" && Number.isFinite(n) ? n : t;
}

/** How an item is written back into its cell: quotes when words have gaps. */
export const itemText = (
  it: number | string | Record<string, unknown>,
): string =>
  typeof it === "number"
    ? String(it)
    : typeof it === "string"
      ? it === "" || /[\s,"]/.test(it)
        ? JSON.stringify(it)
        : it
      : JSON.stringify(it);

/** The object its fields hold: numbers when they read as numbers, words else. */
export function fieldsObject(
  fields: { k: string; v: string }[] | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields ?? []) {
    const k = f.k.trim();
    if (!k) continue;
    const raw = f.v.trim();
    const n = Number(raw);
    out[k] = raw !== "" && Number.isFinite(n) ? n : raw;
  }
  return out;
}

// ---- what moves while a pointer is down ----

export type Sel = { kind: "" | "node" | "edge"; id: string };
export const NO_SEL: Sel = { kind: "", id: "" };

export type Drag =
  | {
      kind: "pan";
      /** where the pointer was on its last word (px of the window): the next
          move says how far the view slides from here */
      cx: number | null;
      cy: number | null;
    }
  | {
      kind: "node";
      id: string;
      /** where the node is now (it follows the pointer) */
      x: number;
      y: number;
      /** where on the node the grab was, from its corner: it stays under the pointer */
      ox: number;
      oy: number;
      moved: boolean;
    }
  | {
      kind: "link";
      from: string;
      /** the end of the link (the pointer, in the world's coordinates) */
      x: number;
      y: number;
      /** the `data-drop` under the pointer: a node, or a node and its slot */
      over: string | null;
    }
  | {
      kind: "map";
      /** the minimap's stretch: map px per world unit, the world it shows, and where the world sits in the box */
      s: number;
      region: { x: number; y: number; w: number; h: number };
      ox: number;
      oy: number;
    }
  | {
      /** a node carried in from the library, hanging off the pointer */
      kind: "new";
      k: Kind;
      /** where it would land, in the world's coordinates (null until the pointer moves) */
      x: number | null;
      y: number | null;
    }
  | {
      /** the exercise's card, grabbed by its header: the card rides along */
      kind: "task";
      /** where the pointer was on its last move (px of the window); the
          offset of the card grows by every step from here */
      x: number | null;
      y: number | null;
    }
  | {
      /** the algorithm's window, taken by its header: it rides the pointer */
      kind: "demo";
      /** where the pointer was on its last move (px of the window); the
          offset of the window grows by every step from here */
      x: number | null;
      y: number | null;
    }
  | {
      /** the solution's window, taken by its header: it rides the pointer too */
      kind: "sol";
      x: number | null;
      y: number | null;
    }
  | {
      /** the drawer's edge, taken: the panel is drawn as wide as the pointer */
      kind: "side";
    }
  | {
      /** the floating library, taken by its top strip: it rides the pointer */
      kind: "lib";
      /** where the pointer was on its last move (px of the window); the
          offset of the panel grows by every step from here */
      x: number | null;
      y: number | null;
    }
  | {
      /** the library's edge, taken: the panel is drawn as wide as the drag */
      kind: "libW";
      /** where the pointer was on its last move (px of the window) */
      cx: number | null;
    }
  | {
      /** the switcher of the panels, taken by its handle: it rides the pointer */
      kind: "menu";
      /** where the pointer was on its last move (px of the window); the
          offset of the switcher grows by every step from here */
      x: number | null;
      y: number | null;
    };

/** The view of the plot: where it sits and how much of the world it shows. */
export interface Vp {
  x: number;
  y: number;
  z: number;
  /** the size of the board on the page, in px (absent until it is measured) */
  w?: number;
  h?: number;
}
