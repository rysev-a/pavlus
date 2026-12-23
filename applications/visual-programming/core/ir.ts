// The core the plot compiles to: a small, pure, expression-only language —
// values, names, calls, one branch, and three bounded walks (the pipeline,
// the fold and the counted loop). No statements, no mutation, no while:
// every form answers a value, and nothing runs forever. The plot's own
// blocks (engine.ts) and its Lisp bodies (lisp.ts) both fold into these
// fifteen forms; a backend is then a printer of the tree into a target's
// idiom — JavaScript first (ir-js.ts), Python and Rust after, from the
// same shape.

/** The sorts of value the core carries: enough for typed backends (Rust
    wants kinds), small enough that a beginner never meets them. */
export type IrType = "num" | "text" | "bool" | "list" | "obj" | "any";

/** One input of a core function: its name and the kind it takes. */
export interface IrParam {
  name: string;
  t: IrType;
}

/** The operators the core keeps as its own words. Everything the plot's
    library offers is one of these — or a fold of them. */
export type IrOp =
  | "add"
  | "sub"
  | "mul"
  | "div"
  | "mod"
  | "min"
  | "max"
  | "gt"
  | "lt"
  | "eq"
  | "and"
  | "or"
  | "not"
  | "len"
  | "sum"
  | "cat"
  | "take"
  | "item"
  | "put"
  | "join"
  | "split"
  | "slice"
  | "sort";

/** The core program. Fifteen forms, every one an expression. */
export type Ir =
  | { k: "lit"; v: number | string | boolean }
  | { k: "ref"; name: string }
  | { k: "list"; items: Ir[] }
  | { k: "obj"; fields: [string, Ir][] }
  | { k: "get"; of: Ir; field: string }
  | { k: "let"; name: string; value: Ir; body: Ir }
  | { k: "lambda"; params: IrParam[]; body: Ir }
  | { k: "op"; op: IrOp; args: Ir[] }
  | { k: "call"; fn: Ir; args: Ir[] }
  | { k: "if"; cond: Ir; then: Ir; else: Ir }
  | { k: "map"; list: Ir; item: string; body: Ir }
  | { k: "filter"; list: Ir; item: string; body: Ir }
  | { k: "flat"; list: Ir; item: string; body: Ir }
  | { k: "fold"; list: Ir; init: Ir; acc: string; item: string; body: Ir }
  | { k: "loop"; count: Ir; init: Ir; state: string; body: Ir };

// ---- building ----

export const irNum = (v: number): Ir => ({ k: "lit", v });
export const irText = (v: string): Ir => ({ k: "lit", v });
export const irBool = (v: boolean): Ir => ({ k: "lit", v });
export const irRef = (name: string): Ir => ({ k: "ref", name });
export const irOp = (op: IrOp, ...args: Ir[]): Ir => ({ k: "op", op, args });
export const irIf = (cond: Ir, then: Ir, els: Ir): Ir => ({
  k: "if",
  cond,
  then,
  else: els,
});
export const irLet = (name: string, value: Ir, body: Ir): Ir => ({
  k: "let",
  name,
  value,
  body,
});
export const irCall = (fn: Ir, ...args: Ir[]): Ir => ({ k: "call", fn, args });
