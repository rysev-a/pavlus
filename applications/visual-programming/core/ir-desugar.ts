// The plot's graph as the core program it is: walk back from the Out along
// the wires, every block becomes its core form, and a value that feeds more
// than one place is given a name (a let) so the work happens once. The Lisp
// a body was written in folds in as well — read once, kept as core — so one
// tree can print to every target. Pure: nodes and wires in, one expression
// out; the graph is never touched.

import {
  type Ir,
  type IrOp,
  type IrParam,
  type IrType,
  irBool,
  irCall,
  irIf,
  irLet,
  irNum,
  irOp,
  irRef,
  irText,
} from "./ir.ts";
import { type LispExpr, type Lit, namesOf, parse } from "./lisp.ts";
import { type FnParam, fieldsObject, type GEdge, type GNode } from "./model.ts";

/** What the kinds a Function declares for its inputs (FnType) mean here. */
const FN_TYPE: Record<string, IrType> = {
  any: "any",
  num: "num",
  str: "text",
  list: "list",
  obj: "obj",
};

/** A name a printed program can carry: letters, digits, _, never a digit
    first. The plot's ids are already tame; the wire is only for safety. */
const ident = (id: string): string => {
  const raw = id.replace(/[^A-Za-z0-9_$]/g, "_");
  return /^[A-Za-z_$]/.test(raw) ? raw : `_${raw}`;
};

/** The nodes stood in the order they answer: a node stands after everything
    that feeds it (Kahn's walk). null when the wires go in a circle. */
const orderOf = (nodes: GNode[], edges: GEdge[]): GNode[] | null => {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ins = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const outs = new Map<string, string[]>();
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to)) continue;
    ins.set(e.to, (ins.get(e.to) ?? 0) + 1);
    const list = outs.get(e.from) ?? [];
    list.push(e.to);
    outs.set(e.from, list);
  }
  const ready = nodes.filter((n) => ins.get(n.id) === 0).map((n) => n.id);
  const out: GNode[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    out.push(byId.get(id)!);
    for (const to of outs.get(id) ?? []) {
      const left = (ins.get(to) ?? 0) - 1;
      ins.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  return out.length === nodes.length ? out : null;
};

// ---- the Lisp, read as core ----

const isLit = (x: LispExpr): x is Lit =>
  typeof x === "object" && x !== null && !Array.isArray(x);

const ARITH: Record<string, IrOp> = {
  "+": "add",
  "-": "sub",
  "*": "mul",
  "/": "div",
  "%": "mod",
};
const CMP: Record<string, IrOp> = { ">": "gt", "<": "lt", "=": "eq" };
const ORDER: Record<string, IrOp> = { min: "min", max: "max" };
const LISTED: Record<string, IrOp> = {
  len: "len",
  sum: "sum",
  cat: "cat",
  take: "take",
  nth: "item",
  put: "put",
  join: "join",
  split: "split",
  slice: "slice",
};

/** One Lisp expression as core: numbers, words and names stay what they are,
    a call becomes the op it names when the core has that word — or a call of
    the name it wants (a backend may still know it). The arithmetic folds
    left, the way the plot's own Lisp reads it. */
const fromLisp = (x: LispExpr): Ir => {
  if (typeof x === "number") return irNum(x);
  if (isLit(x)) return irText(x.lit);
  if (typeof x === "string") return irRef(x);
  const [head, ...args] = x;
  const irs = args.map(fromLisp);
  if (typeof head !== "string") return irCall(fromLisp(head), ...irs);
  if (head === "if") return irIf(irs[0]!, irs[1]!, irs[2] ?? irBool(true));
  if (head === "and" || head === "or")
    return irs.reduce((a, b) => irOp(head, a, b));
  if (head === "not") return irOp("not", irs[0]!);
  if (ARITH[head] || ORDER[head]) {
    const op = (ARITH[head] ?? ORDER[head]) as IrOp;
    return irs.reduce((a, b) => irOp(op, a, b));
  }
  if (CMP[head]) {
    let out: Ir | null = null;
    for (let i = 1; i < irs.length; i++) {
      const pair = irOp(CMP[head]!, irs[i - 1]!, irs[i]!);
      out = out ? irOp("and", out, pair) : pair;
    }
    return out ?? irBool(true);
  }
  if (head === "list") return { k: "list", items: irs };
  if (LISTED[head]) return irOp(LISTED[head]!, ...irs);
  return irCall(irRef(head), ...irs);
};

/** The function a Lisp body is: the free x and y it speaks of are its
    inputs, in that order — the same rule the plot's engine keeps. A body
    over acc and x (a fold), v (a loop) or a and b (a sort) names its own. */
const lispLambda = (src: string, ps?: string[]): Ir => {
  const expr = parse(src);
  const names = ps ?? ["x", "y"].filter((nm) => namesOf(expr).has(nm));
  return {
    k: "lambda",
    params: names.map((name) => ({ name, t: "any" as IrType })),
    body: fromLisp(expr),
  };
};

/** A literal the plot holds in a block — a cell of a list, a field of an
    object — as core. */
const litOf = (v: number | string | Record<string, unknown>): Ir =>
  typeof v === "number"
    ? irNum(v)
    : typeof v === "string"
      ? irText(v)
      : {
          k: "obj",
          fields: Object.keys(v).map((k) => {
            const x = v[k];
            return [
              k,
              typeof x === "number" ? irNum(x) : irText(String(x)),
            ] as [string, Ir];
          }),
        };

// ---- the walk ----

/** Everything one board knows: the core of its Out, and its In blocks as
    the inputs of the function they live in. A Function block nested inside
    asks the same of the board it holds. */
const build = (nodes: GNode[], edges: GEdge[]) => {
  const order = orderOf(nodes, edges);
  if (!order) throw new Error("a link goes in a circle");
  const byId = new Map(order.map((n) => [n.id, n]));
  const uses = new Map<string, number>();
  for (const e of edges) uses.set(e.from, (uses.get(e.from) ?? 0) + 1);
  const feed = (id: string, slot: 0 | 1 | 2): GNode | null => {
    const e = edges.find((w) => w.to === id && w.slot === slot);
    return e ? (byId.get(e.from) ?? null) : null;
  };

  const bound = new Map<string, string>();
  const bindings: { name: string; ir: Ir }[] = [];

  /** The core of whatever feeds `slot` — with a name given when it is read
      twice, so the work happens once. */
  const fed = (id: string, slot: 0 | 1 | 2): Ir | null => {
    const n = feed(id, slot);
    if (!n) return null;
    if ((uses.get(n.id) ?? 0) > 1) {
      const got = bound.get(n.id);
      if (got) return irRef(got);
      const name = `v_${ident(n.id)}`;
      bound.set(n.id, name);
      bindings.push({ name, ir: irOf(n) });
      return irRef(name);
    }
    return irOf(n);
  };

  const wired = (id: string, slot: 0 | 1 | 2, what: string): Ir => {
    const ir = fed(id, slot);
    if (!ir) throw new Error(`${id} waits for its ${what}`);
    return ir;
  };

  /** The function a pipeline asks for: a Function block wired into f, or
      the Lisp the pipeline itself carries. `ps` names what that Lisp may
      speak of — x for the walks, acc and x for the fold. */
  const fnAt = (n: GNode, slot: 0 | 1 | 2, ps: string[]): Ir | null => {
    const f = feed(n.id, slot);
    if (f) return lambdaOf(f, ps);
    const src = n.expr?.trim();
    return src ? lispLambda(src, ps) : null;
  };

  const irOf = (n: GNode): Ir => {
    const w = (slot: 0 | 1 | 2, what: string): Ir => wired(n.id, slot, what);
    switch (n.kind) {
      case "num":
        return irNum(n.value ?? 0);
      case "str":
        return irText(n.text ?? "");
      case "obj": {
        const o = fieldsObject(n.fields);
        return {
          k: "obj",
          fields: Object.keys(o).map((k) => {
            const v = o[k]!;
            return [
              k,
              typeof v === "number" ? irNum(v) : irText(String(v)),
            ] as [string, Ir];
          }),
        };
      }
      case "list": {
        const items = (n.items ?? []).map(litOf);
        for (const s of [0, 1] as const) {
          const ir = fed(n.id, s);
          if (ir) items.push(ir);
        }
        return { k: "list", items };
      }
      case "add":
      case "sub":
      case "mul":
      case "div":
      case "mod":
      case "min":
      case "max":
      case "gt":
      case "lt":
      case "eq":
      case "and":
      case "or":
        return irOp(n.kind, w(0, "a"), w(1, "b"));
      case "not":
        return irOp("not", w(0, "a"));
      // switch reads the same way the if does: what waits or broke counts
      // as no, so the two fold into one core form
      case "if":
      case "switch":
        return irIf(w(0, "cond"), w(1, "then"), w(2, "else"));
      case "map":
      case "filter":
      case "flat": {
        const fn = fnAt(n, 1, ["x"]);
        if (!fn || fn.k !== "lambda")
          throw new Error(
            `${n.kind} needs a function — write one over x, or wire one into f`,
          );
        // the walk keeps the body bare: the item's name is its own field,
        // taken from the function's first input
        return {
          k: n.kind,
          list: w(0, "xs"),
          item: fn.params[0]?.name ?? "x",
          body: fn.body,
        };
      }
      case "sort": {
        const list = w(0, "xs");
        const src = n.expr?.trim();
        return src
          ? irOp("sort", list, lispLambda(src, ["a", "b"]))
          : irOp("sort", list);
      }
      case "fold": {
        const fn = fnAt(n, 2, ["acc", "x"]);
        if (!fn || fn.k !== "lambda")
          throw new Error(
            "fold needs a function — write one over acc and x, or wire one into f",
          );
        return {
          k: "fold",
          list: w(0, "xs"),
          init: fed(n.id, 1) ?? { k: "list", items: [] },
          acc: fn.params[0]?.name ?? "acc",
          item: fn.params[1]?.name ?? "x",
          body: fn.body,
        };
      }
      case "repeat": {
        const fn = fnAt(n, 2, ["v"]);
        if (!fn || fn.k !== "lambda")
          throw new Error(
            "repeat needs a function — write one over v, or wire one into f",
          );
        return {
          k: "loop",
          count: w(1, "n"),
          init: w(0, "v"),
          state: fn.params[0]?.name ?? "v",
          body: fn.body,
        };
      }
      case "item":
        return irOp("item", w(0, "xs"), w(1, "i"));
      case "put":
        return irOp("put", w(0, "xs"), w(1, "i"), w(2, "v"));
      case "take":
        return irOp("take", w(0, "xs"), w(1, "n"));
      case "cat":
        return irOp("cat", w(0, "a"), w(1, "b"));
      case "len":
      case "sum":
        return irOp(n.kind, w(0, "xs"));
      case "join":
        return irOp("join", w(0, "xs"), irText(n.sep ?? ","));
      case "split":
        return irOp("split", w(0, "text"), irText(n.delim ?? ","));
      case "slice": {
        const x = w(0, "x");
        const from = irNum(n.from?.trim() ? Number(n.from) : 0);
        return n.to?.trim()
          ? irOp("slice", x, from, irNum(Number(n.to)))
          : irOp("slice", x, from);
      }
      case "fn":
        return lambdaOf(n, []);
      case "call": {
        const f = w(0, "f");
        // a lambda knows its own count of inputs; anything else takes the
        // slots the wires already hold (x and y, as the engine reads it)
        const arity = f.k === "lambda" ? f.params.length : 2;
        const args: Ir[] = [];
        for (let i = 0; i < arity; i++) {
          const arg = fed(n.id, (i + 1) as 0 | 1 | 2);
          if (arg) args.push(arg);
        }
        return irCall(f, ...args);
      }
      case "arg":
        return irRef(n.name ?? "x");
      case "out":
        return w(0, "a value");
      default:
        throw new Error(`${n.kind} is not part of the core yet`);
    }
  };

  /** The inputs the board declares: one per In block, the kind it was
      given (for the typed backends), any when it was not. */
  const params = (meta?: FnParam[]): IrParam[] =>
    order
      .filter((m) => m.kind === "arg")
      .map((m) => {
        const name = m.name ?? "x";
        const t = meta?.find((p) => p.name === name)?.type;
        return { name, t: (t && FN_TYPE[t]) || "any" };
      });

  /** The answer of the board: the Out's value, with the names the shared
      blocks were given bound around it. */
  const out = (): Ir => {
    const o = nodes.find((m) => m.kind === "out");
    if (!o) throw new Error("no Out — the scheme answers nothing");
    let ir = wired(o.id, 0, "a value");
    for (const b of bindings) ir = irLet(b.name, b.ir, ir);
    return ir;
  };

  return { out, params };
};

/** A Function block as a core function: the In blocks inside name its
    inputs, its Out is the body. A block of Lisp instead reads as Lisp. */
const lambdaOf = (f: GNode, ps: string[]): Ir => {
  if (f.kind !== "fn") throw new Error(`${f.id} is not a function`);
  const body = f.body;
  if (!body || !body.nodes.length) {
    const src = f.expr?.trim();
    if (!src) throw new Error(`${f.id} is an empty function`);
    return lispLambda(src);
  }
  const inner = build(body.nodes, body.edges);
  return { k: "lambda", params: inner.params(f.params), body: inner.out() };
};

/** The board's answer as one core expression: whatever the Out reads. */
export const desugarGraph = (nodes: GNode[], edges: GEdge[]): Ir =>
  build(nodes, edges).out();

/** A Function block as a core function of its own. */
export const desugarFn = (n: GNode): Ir => lambdaOf(n, []);
