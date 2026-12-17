// The meaning of the graph: every node's value, worked out from the values of
// the nodes that feed it, in order. Pure data in, pure data out — the same
// graph always answers the same, so the plot can show every value as it is
// edited, live.

import {
  type Closure,
  evalLisp,
  isClosure,
  type LispValue,
  evaluate as lispEvaluate,
  namesOf,
  parse as parseLisp,
  truthy,
  why,
} from "./lisp.ts";
import { fieldsObject, type GEdge, type GNode, type Kind } from "./model.ts";

/** What travels in a list: a number, words, or a JSON object. */
export type Item = number | string | Record<string, unknown>;
/** What a link holds: any of it, a list, a yes/no, or a function. */
export type Value =
  | number
  | string
  | boolean
  | Item[]
  | Record<string, unknown>
  | Closure;

export interface Derived {
  /** what each node's output reads: "42" or "[2, 4, 6]" */
  vals: Record<string, string>;
  /** what stopped a node from having a value */
  errs: Record<string, string>;
}

const fmtNum = (v: number): string => {
  if (!Number.isFinite(v)) return String(v);
  return String(Math.round(v * 10000) / 10000);
};

const fmtItem = (v: Item): string =>
  typeof v === "number" ? fmtNum(v) : JSON.stringify(v);

export const fmt = (v: Value): string => {
  if (Array.isArray(v))
    return `[${v
      .slice(0, 8)
      .map(fmtItem)
      .join(", ")}${v.length > 8 ? ", …" : ""}]`;
  if (typeof v === "boolean") return String(v);
  if (isClosure(v)) return `(fn ${v.params.join(" ")})`;
  if (typeof v === "string") return v.length > 40 ? `${v.slice(0, 39)}…` : v;
  if (typeof v === "number") return fmtNum(v);
  const json = JSON.stringify(v) ?? "{}";
  return json.length > 60 ? `${json.slice(0, 59)}…` : json;
};

/** The link that feeds an input, if there is one. */
const feed = (edges: GEdge[], id: string, slot: 0 | 1 | 2): string | null => {
  const e = edges.find((e) => e.to === id && e.slot === slot);
  return e ? e.from : null;
};

class Needs extends Error {}

/** The nodes in an order that computes each one after everything that feeds it. */
function topo(nodes: GNode[], edges: GEdge[]): GNode[] | null {
  const ids = nodes.map((n) => n.id);
  const ins = new Map<string, number>(ids.map((id) => [id, 0]));
  const outs = new Map<string, string[]>();
  for (const e of edges) {
    if (!ins.has(e.from) || !ins.has(e.to)) continue;
    ins.set(e.to, ins.get(e.to)! + 1);
    const list = outs.get(e.from) ?? [];
    list.push(e.to);
    outs.set(e.from, list);
  }
  const queue = ids.filter((id) => ins.get(id) === 0).sort();
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const to of outs.get(id) ?? []) {
      const left = ins.get(to)! - 1;
      ins.set(to, left);
      if (left === 0) queue.push(to);
    }
  }
  if (order.length !== nodes.length) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return order.map((id) => byId.get(id)!);
}

/** The number an arithmetic input takes: the node that feeds it must give one. */
const numIn = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  slot: 0 | 1 | 2,
  name: string,
): number => {
  const from = feed(edges, id, slot);
  if (!from) throw new Needs(`needs ${name}`);
  const v = val.get(from);
  if (v === undefined) throw new Needs(`waits for ${name}`);
  if (typeof v !== "number") throw new Needs(`${name} wants a number`);
  return v;
};

/** A condition: a number or a yes/no both go (a no and a 0 are the same false). */
const condIn = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  name: string,
  slot: 0 | 1 | 2 = 0,
): number | boolean => {
  const from = feed(edges, id, slot);
  if (!from) throw new Needs(`needs ${name}`);
  const v = val.get(from);
  if (v === undefined) throw new Needs(`waits for ${name}`);
  if (typeof v !== "number" && typeof v !== "boolean")
    throw new Needs(`${name} wants a number`);
  return v;
};

/** A condition that answers null when nothing (or something broken) feeds it
    — `and` and `or` read their inputs through it, so a test that waits on a
    list that is not there yet simply counts as no, not as an error. */
const softCond = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  name: string,
  slot: 0 | 1 | 2 = 0,
): number | boolean | null => {
  try {
    return condIn(val, edges, id, name, slot);
  } catch {
    return null;
  }
};

const listIn = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  name: string,
  slot: 0 | 1 | 2 = 0,
): Item[] => {
  const from = feed(edges, id, slot);
  if (!from) throw new Needs(`needs ${name}`);
  const v = val.get(from);
  if (v === undefined) throw new Needs(`waits for ${name}`);
  if (!Array.isArray(v)) throw new Needs(`${name} wants a list`);
  return v;
};

const textIn = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  name: string,
): string => {
  const from = feed(edges, id, 0);
  if (!from) throw new Needs(`needs ${name}`);
  const v = val.get(from);
  if (v === undefined) throw new Needs(`waits for ${name}`);
  if (typeof v !== "string") throw new Needs(`${name} wants text`);
  return v;
};

/** Whatever the feeding node gives — the `any` inputs and the Out take it all. */
const anyIn = (
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  slot: 0 | 1 | 2,
  name: string,
): Value => {
  const from = feed(edges, id, slot);
  if (!from) throw new Needs(`needs ${name}`);
  const v = val.get(from);
  if (v === undefined) throw new Needs(`waits for ${name}`);
  return v;
};

/** The function a pipeline runs over each x: an empty one is no function. */
const pipeFn = (
  n: GNode,
  empty: string,
  names: Record<string, Item>,
): LispValue => {
  if (!n.expr?.trim()) throw new Needs(empty);
  return evalLisp(n.expr, names);
};

/** What of a body's answer may sit in a list: numbers, words, objects stay; the rest falls back. */
const asItem = (v: LispValue, fallback: Item): Item =>
  typeof v === "number" || typeof v === "string"
    ? v
    : typeof v === "object" && v !== null && !Array.isArray(v) && !isClosure(v)
      ? v
      : fallback;

/** Computes the output of one node from the values of its inputs. */
function compute(n: GNode, val: Map<string, Value>, edges: GEdge[]): Value {
  const k: Kind = n.kind;
  switch (k) {
    case "num":
      return n.value ?? 0;
    case "str":
      return n.text ?? "";
    case "obj":
      return fieldsObject(n.fields);
    case "list": {
      // the cells it holds, plus whatever is wired into a and b — a list
      // composed of wires, the way a function's scheme builds one mid-flight
      const items: Item[] = n.items ? [...n.items] : [];
      const a = feed(edges, n.id, 0);
      const b = feed(edges, n.id, 1);
      if (b && !a) throw new Needs("wire the first input before the second");
      if (a) items.push(anyIn(val, edges, n.id, 0, "a") as Item);
      if (b) items.push(anyIn(val, edges, n.id, 1, "b") as Item);
      return items;
    }
    case "add":
      return numIn(val, edges, n.id, 0, "a") + numIn(val, edges, n.id, 1, "b");
    case "sub":
      return numIn(val, edges, n.id, 0, "a") - numIn(val, edges, n.id, 1, "b");
    case "mul":
      return numIn(val, edges, n.id, 0, "a") * numIn(val, edges, n.id, 1, "b");
    case "div": {
      const b = numIn(val, edges, n.id, 1, "b");
      if (b === 0) throw new Needs("division by zero");
      return numIn(val, edges, n.id, 0, "a") / b;
    }
    case "mod": {
      const b = numIn(val, edges, n.id, 1, "b");
      if (b === 0) throw new Needs("division by zero");
      return numIn(val, edges, n.id, 0, "a") % b;
    }
    case "min":
      return Math.min(
        numIn(val, edges, n.id, 0, "a"),
        numIn(val, edges, n.id, 1, "b"),
      );
    case "max":
      return Math.max(
        numIn(val, edges, n.id, 0, "a"),
        numIn(val, edges, n.id, 1, "b"),
      );
    case "map": {
      const xs = listIn(val, edges, n.id, "xs");
      const f = wiredFn(val, edges, n.id, 1);
      return xs.map(
        (x): Item =>
          f
            ? asItem(applyFn(f, [x]), x)
            : asItem(
                pipeFn(
                  n,
                  "map needs a function — write one over x, e.g. (* x 10), or wire one into f",
                  { x },
                ),
                x,
              ),
      );
    }
    case "filter": {
      const xs = listIn(val, edges, n.id, "xs");
      const f = wiredFn(val, edges, n.id, 1);
      return xs.filter((x) =>
        truthy(
          f
            ? (applyFn(f, [x]) as LispValue)
            : pipeFn(
                n,
                "filter needs a function — write a test over x, e.g. (> x 2), or wire one into f",
                { x },
              ),
        ),
      );
    }
    case "flat": {
      const xs = listIn(val, edges, n.id, "xs");
      const f = wiredFn(val, edges, n.id, 1);
      return xs.flatMap((x): Item[] => {
        const r = f
          ? (applyFn(f, [x]) as LispValue)
          : pipeFn(
              n,
              "flatMap needs a function — write one over x, e.g. (list x x), or wire one into f",
              { x },
            );
        if (Array.isArray(r)) return r.map((v) => asItem(v, x));
        return [asItem(r, x)];
      });
    }
    case "sort": {
      const xs = listIn(val, edges, n.id, "xs");
      const cmp = (a: Item, b: Item): number => {
        if (typeof a === "number" && typeof b === "number") return a - b;
        if (typeof a === "string" && typeof b === "string")
          return a < b ? -1 : a > b ? 1 : 0;
        return typeof a === "number" ? -1 : 1;
      };
      const by = (a: Item, b: Item): number => {
        if (!n.expr?.trim()) return cmp(a, b);
        const r = evalLisp(n.expr, { a, b });
        return typeof r === "number" ? r : 0;
      };
      return [...xs].sort(by);
    }
    case "fold": {
      // the walk with memory: acc carries what the walk has so far, x is the
      // box it stands on; first (when wired) is what the walk starts from;
      // the step is the body text — or a Function wired into f
      const xs = listIn(val, edges, n.id, "xs");
      const f = wiredFn(val, edges, n.id, 2);
      const src = n.expr?.trim();
      if (!f && !src)
        throw new Needs(
          "fold needs a function — wire one into f, or write one over acc and x, e.g. (+ acc x)",
        );
      let acc: Value = [];
      const first = feed(edges, n.id, 1);
      if (first) acc = anyIn(val, edges, n.id, 1, "first");
      for (const x of xs)
        acc = f ? applyFn(f, [acc, x]) : (evalLisp(src!, { acc, x }) as Value);
      return acc;
    }
    case "repeat": {
      // the loop of the algorithms: the body folds v into itself, n times over
      const v = anyIn(val, edges, n.id, 0, "v");
      const count = numIn(val, edges, n.id, 1, "n");
      if (!Number.isInteger(count) || count < 0)
        throw new Needs("n wants a whole number of 0 or more");
      if (count > 10000) throw new Needs("n is too big — repeat goes to 10000");
      const f = wiredFn(val, edges, n.id, 2);
      const src = n.expr?.trim();
      if (!f && !src)
        throw new Needs(
          "repeat needs a body — wire a Function into f, or write one over v, e.g. (rev v)",
        );
      let cur = v;
      for (let k = 0; k < count; k++)
        cur = f ? applyFn(f, [cur]) : (evalLisp(src!, { v: cur }) as Value);
      return cur;
    }
    case "take": {
      const xs = listIn(val, edges, n.id, "xs");
      const k = numIn(val, edges, n.id, 1, "n");
      if (k < 0) throw new Needs("n wants 0 or more");
      return xs.slice(0, Math.floor(k));
    }
    case "cat": {
      const a = listIn(val, edges, n.id, "a");
      const b = listIn(val, edges, n.id, "b", 1);
      return [...a, ...b];
    }
    case "item": {
      const xs = listIn(val, edges, n.id, "xs");
      const i = numIn(val, edges, n.id, 1, "i");
      if (!Number.isInteger(i)) throw new Needs("i wants a whole number");
      if (i < 0 || i >= xs.length) throw new Needs("i is outside the list");
      return xs[i]!;
    }
    case "put": {
      const xs = listIn(val, edges, n.id, "xs");
      const i = numIn(val, edges, n.id, 1, "i");
      const v = anyIn(val, edges, n.id, 2, "v");
      if (!Number.isInteger(i)) throw new Needs("i wants a whole number");
      if (i < 0 || i >= xs.length) throw new Needs("i is outside the list");
      return xs.map((old, k) => (k === i ? (v as Item) : old));
    }
    case "len":
      return listIn(val, edges, n.id, "xs").length;
    case "sum":
      return listIn(val, edges, n.id, "xs").reduce<number>(
        (a, x) => a + (typeof x === "number" ? x : Number(x) || 0),
        0,
      );
    case "join":
      return listIn(val, edges, n.id, "xs")
        .map((x) =>
          typeof x === "object" && x !== null ? JSON.stringify(x) : String(x),
        )
        .join(n.sep ?? ",");
    case "if": {
      const c = condIn(val, edges, n.id, "cond");
      return truthy(c)
        ? anyIn(val, edges, n.id, 1, "a")
        : anyIn(val, edges, n.id, 2, "b");
    }
    case "switch": {
      const c = condIn(val, edges, n.id, "cond");
      return c === 0 || c === false
        ? anyIn(val, edges, n.id, 1, "a")
        : anyIn(val, edges, n.id, 2, "b");
    }
    case "gt":
      return numIn(val, edges, n.id, 0, "a") > numIn(val, edges, n.id, 1, "b");
    case "lt":
      return numIn(val, edges, n.id, 0, "a") < numIn(val, edges, n.id, 1, "b");
    case "eq": {
      const a = anyIn(val, edges, n.id, 0, "a");
      const b = anyIn(val, edges, n.id, 1, "b");
      return a === b;
    }
    case "and": {
      // a soft gate: what waits or broke behind it counts as no, so a scheme
      // can ask (and (> (len acc) 0) (> (last acc) x)) without the last
      // blowing up on an empty list — the same short step the text takes
      const a = softCond(val, edges, n.id, "a");
      if (a === null || !truthy(a)) return false;
      const b = softCond(val, edges, n.id, "b", 1);
      return b !== null && truthy(b);
    }
    case "or": {
      const a = softCond(val, edges, n.id, "a");
      if (a !== null && truthy(a)) return true;
      const b = softCond(val, edges, n.id, "b", 1);
      return b !== null && truthy(b);
    }
    case "not":
      return !truthy(condIn(val, edges, n.id, "a"));
    case "split":
      return textIn(val, edges, n.id, "text").split(n.delim ?? ",");
    case "slice": {
      const v = anyIn(val, edges, n.id, 0, "x");
      const from = n.from?.trim() ? Number(n.from) : 0;
      const to = n.to?.trim() ? Number(n.to) : undefined;
      if (!Number.isFinite(from) || (to !== undefined && !Number.isFinite(to)))
        throw new Needs("slice wants numbers for its window");
      if (typeof v === "string") return v.slice(from, to);
      if (Array.isArray(v)) return v.slice(from, to);
      throw new Needs("slice wants text or a list");
    }
    case "fn": {
      // a function value: composed of a call over its names — or, when it
      // carries a scheme, of the small blocks drawn inside it: its In nodes
      // are the inputs, its Out is the answer, wires on x or y fix them
      const body = n.body;
      if (body && body.nodes.length) {
        const params: string[] = [];
        const env: Record<string, LispValue> = {};
        for (const nm of ["x", "y"]) {
          const slot = (nm === "x" ? 0 : 1) as 0 | 1;
          const from = feed(edges, n.id, slot);
          if (from) {
            const v = val.get(from);
            if (v === undefined) throw new Needs(`waits for ${nm}`);
            env[nm] = v as LispValue;
          } else if (body.nodes.some((b) => b.kind === "arg" && b.name === nm))
            params.push(nm);
        }
        if (!params.length)
          throw new Needs(
            "the function takes nothing: put an In inside its scheme and leave that input unwired",
          );
        return { params, body: 0, env, graph: body };
      }
      // a function of text: composed of a call over its names, the free ones its
      // interface — the inputs it takes and the answer the call gives back
      const src = n.expr?.trim();
      if (!src)
        throw new Needs(
          "the function is empty — compose it of elements such as +, −",
        );
      const bodyExpr = parseLisp(src);
      if (!Array.isArray(bodyExpr))
        throw new Needs(
          "compose the function of elements — a call over x and y, e.g. (+ x y)",
        );
      const used = namesOf(bodyExpr);
      const env: Record<string, LispValue> = {};
      const params: string[] = [];
      for (const nm of ["x", "y"]) {
        const slot = nm === "x" ? 0 : 1;
        const from = feed(edges, n.id, slot);
        if (from) {
          const v = val.get(from);
          if (v === undefined) throw new Needs(`waits for ${nm}`);
          env[nm] = v as LispValue;
        } else if (used.has(nm)) params.push(nm);
      }
      if (!params.length)
        throw new Needs(
          "the function takes nothing: leave x (or y) free in the body — the free names are its inputs",
        );
      return { params, body: bodyExpr, env };
    }
    case "arg": {
      // an input of the function it lives in: the seed holds what the call
      // bound to it (or what the wire on the function carries, when shown)
      const seeded = val.get(n.id);
      if (seeded !== undefined) return seeded;
      throw new Needs(
        "an input answers only while its function runs — call the function, or wire it somewhere",
      );
    }
    case "call": {
      const f = anyIn(val, edges, n.id, 0, "f");
      if (!isClosure(f)) throw new Needs("f wants a function");
      const args: LispValue[] = [];
      f.params.forEach((p, i) => {
        args.push(
          anyIn(val, edges, n.id, (i + 1) as 0 | 1 | 2, p) as LispValue,
        );
      });
      return applyFn(f as unknown as Value, args as unknown as Value[]);
    }
    case "out": {
      return anyIn(val, edges, n.id, 0, "a value");
    }
  }
}

/** The function wired into an input, if there is one — else null. */
function wiredFn(
  val: Map<string, Value>,
  edges: GEdge[],
  id: string,
  slot: 0 | 1 | 2,
): Value | null {
  if (!feed(edges, id, slot)) return null;
  return anyIn(val, edges, id, slot, "f");
}

/** Calls a function value with its arguments, in order: a lambda of text or a
    function composed as a scheme — both answer the same way. */
function applyFn(f: Value, args: Value[]): Value {
  if (!isClosure(f)) throw new Needs("wants a function");
  if (f.graph) {
    const graph = f.graph as unknown as { nodes: GNode[]; edges: GEdge[] };
    const inner = topo(graph.nodes, graph.edges);
    if (!inner) throw new Needs("the function's scheme is a circle");
    const val = new Map<string, Value>();
    for (const a of graph.nodes)
      if (a.kind === "arg") {
        const i = f.params.indexOf(a.name ?? "");
        if (i >= 0) {
          if (args[i] === undefined)
            throw new Needs(`the function waits for ${a.name}`);
          val.set(a.id, args[i]!);
        } else if (f.env[a.name ?? ""] !== undefined)
          val.set(a.id, f.env[a.name ?? ""] as Value);
      }
    let answer: Value | undefined;
    let got = false;
    for (const nn of inner) {
      let v: Value;
      try {
        v = compute(nn, val, graph.edges);
      } catch {
        // the node keeps no value; whatever feeds on it waits — the same
        // grace the plot itself gives: one block failing is not the call
        // failing, a soft gate (and/or) reads the gap as no
        continue;
      }
      val.set(nn.id, v);
      if (nn.kind === "out") {
        answer = v;
        got = true;
      }
    }
    if (!got || answer === undefined)
      throw new Needs("the function's scheme has no Out");
    return answer;
  }
  if (args.length !== f.params.length)
    throw new Needs(
      `the function wants ${f.params.length}, got ${args.length}`,
    );
  const env = { ...f.env };
  f.params.forEach((p, i) => {
    env[p] = args[i] as LispValue;
  });
  return lispEvaluate(f.body, env) as Value;
}

/** What every node answers: the value map, in wire order. `seed` holds the
    answers bound to a function's In nodes while its scheme runs or shows. */
export function values(
  nodes: GNode[],
  edges: GEdge[],
  seed?: Map<string, Value>,
): Map<string, Value> {
  const val = new Map<string, Value>(seed ?? []);
  const order = topo(nodes, edges);
  if (order)
    for (const n of order) {
      try {
        val.set(n.id, compute(n, val, edges));
      } catch {
        // the node keeps no value; whatever feeds on it waits
      }
    }
  return val;
}

/** Evaluates the whole graph: what each node shows, and what stopped it.
    In definition mode — the body of a Function being composed — the missing
    inputs are the norm, not faults: an In with nothing yet, and everything
    that waits on it, stay quiet; only real faults speak up. */
export function evaluate(
  nodes: GNode[],
  edges: GEdge[],
  seed?: Map<string, Value>,
  defMode = false,
): Derived {
  const vals: Record<string, string> = {};
  const errs: Record<string, string> = {};
  const val = new Map<string, Value>(seed ?? []);
  const order = topo(nodes, edges);
  if (order) {
    for (const n of order) {
      try {
        val.set(n.id, compute(n, val, edges));
        vals[n.id] = fmt(val.get(n.id)!);
      } catch (e) {
        const msg = e instanceof Needs ? e.message.replace(/^ /, "") : why(e);
        if (defMode && (n.kind === "arg" || /^needs |^waits for /.test(msg))) {
          vals[n.id] = "";
        } else {
          errs[n.id] = msg;
          vals[n.id] = "";
        }
      }
    }
  }
  // the nodes a loop cut off (and the loops themselves); an answer that is
  // the empty word counts as answered, so only what was never walked is named
  for (const n of nodes)
    if (!(n.id in vals)) {
      errs[n.id] = "a link goes in a circle";
      vals[n.id] = "";
    }
  return { vals, errs };
}
