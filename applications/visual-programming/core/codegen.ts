// The graph as the Lisp program it is: every node a call, every link an
// argument, every Out a define. The plot draws the program; the program
// explains the plot. Reading it is the point.

import { fieldsObject, type GEdge, type GNode } from "./model.ts";

/**
 * The code for the value feeding input `slot` of `to` — "_" when nothing is
 * linked there (the call waits for it).
 */
const argOf = (
  nodes: GNode[],
  edges: GEdge[],
  to: string,
  slot: 0 | 1 | 2,
  seen: Set<string>,
): string => {
  const e = edges.find((e) => e.to === to && e.slot === slot);
  const from = e && nodes.find((n) => n.id === e.from);
  return from ? exprOf(nodes, from, edges, seen) : "_";
};

/** The code of whatever is wired into `slot` — null when nothing is. */
const wiredArg = (
  nodes: GNode[],
  edges: GEdge[],
  to: string,
  slot: 0 | 1 | 2,
  seen: Set<string>,
): string | null => {
  const e = edges.find((e) => e.to === to && e.slot === slot);
  const from = e && nodes.find((n) => n.id === e.from);
  return from ? exprOf(nodes, from, edges, seen) : null;
};

/**
 * A Function block as a lambda: its In blocks name the params, its Out is the
 * body. This walks the diagram inside the block.
 */
const fnLambda = (n: GNode): string => {
  const body = n.body;
  if (!body) {
    const f = n.expr?.trim() || "x";
    return `(lambda (x y) ${f})`;
  }
  const params = body.nodes
    .filter((m) => m.kind === "arg")
    .map((m) => m.name ?? "x");
  const out = body.nodes.find((m) => m.kind === "out");
  const inner = out
    ? exprOf(body.nodes, out, body.edges, new Set())
    : "; the function is empty";
  return `(lambda (${params.join(" ")}) ${inner})`;
};

/** The call a node is: its inputs' code as the arguments. */
export function exprOf(
  nodes: GNode[],
  n: GNode,
  edges: GEdge[],
  seen: Set<string> = new Set(),
): string {
  if (seen.has(n.id)) return "; loop";
  seen.add(n.id);
  const arg = (slot: 0 | 1 | 2) => argOf(nodes, edges, n.id, slot, seen);
  switch (n.kind) {
    case "num":
      return String(n.value ?? 0);
    case "str":
      return JSON.stringify(n.text ?? "");
    case "obj": {
      const o = fieldsObject(n.fields);
      return Object.keys(o).length ? `(json '${JSON.stringify(o)})` : "(json)";
    }
    case "list": {
      // the cells it holds, plus whatever is wired into a and b
      const wired = [0, 1]
        .map((s) => wiredArg(nodes, edges, n.id, s as 0 | 1, seen))
        .filter((s): s is string => s !== null);
      const items = [
        ...(n.items ?? []).map((x) =>
          typeof x === "number" ? String(x) : JSON.stringify(x),
        ),
        ...wired,
      ];
      return items.length ? `(list ${items.join(" ")})` : "(list)";
    }
    case "add":
      return `(+ ${arg(0)} ${arg(1)})`;
    case "sub":
      return `(- ${arg(0)} ${arg(1)})`;
    case "mul":
      return `(* ${arg(0)} ${arg(1)})`;
    case "div":
      return `(/ ${arg(0)} ${arg(1)})`;
    case "mod":
      return `(% ${arg(0)} ${arg(1)})`;
    case "min":
      return `(min ${arg(0)} ${arg(1)})`;
    case "max":
      return `(max ${arg(0)} ${arg(1)})`;
    case "map": {
      const f = wiredArg(nodes, edges, n.id, 1, seen);
      return f
        ? `(map ${f} ${arg(0)})`
        : `(map (lambda (x) ${n.expr?.trim() || "x"}) ${arg(0)})`;
    }
    case "filter": {
      const f = wiredArg(nodes, edges, n.id, 1, seen);
      return f
        ? `(filter ${f} ${arg(0)})`
        : `(filter (lambda (x) ${n.expr?.trim() || "true"}) ${arg(0)})`;
    }
    case "flat": {
      const f = wiredArg(nodes, edges, n.id, 1, seen);
      return f
        ? `(flat-map ${f} ${arg(0)})`
        : `(flat-map (lambda (x) ${n.expr?.trim() || "(list x)"}) ${arg(0)})`;
    }
    case "sum":
      return `(sum ${arg(0)})`;
    case "join":
      return `(join ${arg(0)} ${JSON.stringify(n.sep ?? ",")})`;
    case "if":
      return `(if ${arg(0)} ${arg(1)} ${arg(2)})`;
    case "switch":
      return `(switch ${arg(0)} ${arg(1)} ${arg(2)})`;
    case "split":
      return `(split ${arg(0)} ${JSON.stringify(n.delim ?? ",")})`;
    case "slice": {
      const to = n.to?.trim() ? ` ${Number(n.to)}` : "";
      return `(slice ${arg(0)} ${Number(n.from ?? 0) || 0}${to})`;
    }
    case "sort": {
      const xs = arg(0);
      return n.expr?.trim()
        ? `(sort ${xs} (lambda (a b) ${n.expr.trim()}))`
        : `(sort ${xs})`;
    }
    case "fold": {
      const f = wiredArg(nodes, edges, n.id, 2, seen);
      const rest = `${arg(0)} ${arg(1)}`;
      return f
        ? `(fold ${rest} ${f})`
        : `(fold ${rest} (lambda (acc x) ${n.expr?.trim() || "(+ acc x)"}))`;
    }
    case "repeat": {
      const f = wiredArg(nodes, edges, n.id, 2, seen);
      return f
        ? `(repeat ${arg(1)} ${f} ${arg(0)})`
        : `(repeat ${arg(1)} (lambda (v) ${n.expr?.trim() || "v"}) ${arg(0)})`;
    }
    case "take":
      return `(take ${arg(0)} ${arg(1)})`;
    case "cat":
      return `(cat ${arg(0)} ${arg(1)})`;
    case "gt":
      return `(> ${arg(0)} ${arg(1)})`;
    case "lt":
      return `(< ${arg(0)} ${arg(1)})`;
    case "eq":
      return `(= ${arg(0)} ${arg(1)})`;
    case "and":
      return `(and ${arg(0)} ${arg(1)})`;
    case "or":
      return `(or ${arg(0)} ${arg(1)})`;
    case "not":
      return `(not ${arg(0)})`;
    case "arg":
      return n.name ?? "x";
    case "item":
      return `(nth ${arg(0)} ${arg(1)})`;
    case "put":
      return `(put ${arg(0)} ${arg(1)} ${arg(2)})`;
    case "len":
      return `(len ${arg(0)})`;
    case "fn":
      return fnLambda(n);
    case "call":
      // a partial application is not named here: the wires hold the fixed ones
      return `(${arg(0)} ${arg(1)} ${arg(2)})`;
    case "out":
      // an Out inside an expression is just the value it shows
      return arg(0);
  }
}

/**
 * The whole program: one `(define outN ...)` per Out, in the order of their
 * ids. The names — out1, out2 — are the order of the Outs on the plot.
 */
export function program(nodes: GNode[], edges: GEdge[]): string {
  const outs = nodes
    .filter((n) => n.kind === "out")
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  if (!outs.length) return "; add an Out to see what the plot means";
  return outs
    .map((n, i) => `(define out${i + 1}\n  ${exprOf(nodes, n, edges)})`)
    .join("\n\n");
}
