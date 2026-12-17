// A small Lisp, enough for the bodies of the pipelines: numbers, names and
// calls — arithmetic, comparisons, conditions, and `(list …)` for the flat
// maps. `(* x 10)`, `(> x 2)`, `(if (> x 0) x (- x))`. Pure: an expression and
// an environment in, a number, a boolean or a list out. Errors are values of a
// kind: a `LispError` says what and where, and the plot shows it on the node.

export class LispError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LispError";
  }
}

export type LispValue =
  | number
  | boolean
  | string
  | Record<string, unknown>
  | Closure
  | LispValue[];

/** A function as a value: its names, its body, and the names it was born with.
    A function composed as a scheme carries its graph instead — `graph` is the
    plot's own data (its arg nodes take the arguments, its Out is the answer). */
export interface Closure {
  params: string[];
  body: LispExpr;
  env: Record<string, LispValue>;
  graph?: { nodes: unknown[]; edges: unknown[] };
}

export const isClosure = (v: unknown): v is Closure =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  "params" in v &&
  "body" in v;

/** A word in quotes: a value of its own, never looked up as a name. */
export interface Lit {
  lit: string;
}

/** An expression: a number, a name, a quoted word, or a call `(op arg ...)`. */
export type LispExpr = number | string | Lit | [LispExpr, ...LispExpr[]];

const lit = (t: string): Lit => ({ lit: t.slice(1, -1) });

const isLit = (x: unknown): x is Lit =>
  typeof x === "object" && x !== null && "lit" in x && !Array.isArray(x);

const fail = (message: string): never => {
  throw new LispError(message);
};

// ---- reading ----

const tokenize = (src: string): string[] => {
  const out: string[] = [];
  let token = "";
  for (const ch of src.replace(/;[^\n]*/g, " ")) {
    if (ch === "(" || ch === ")") {
      if (token) out.push(token);
      token = "";
      out.push(ch);
    } else if (/\s/.test(ch)) {
      if (token) out.push(token);
      token = "";
    } else token += ch;
  }
  if (token) out.push(token);
  return out;
};

const NUMBER = /^-?\d+(\.\d+)?$/;

/** Parses one expression; anything after it is an error. */
export function parse(src: string): LispExpr {
  const tokens = tokenize(src);
  if (!tokens.length) fail("write an expression");
  let pos = 0;
  const read = (): LispExpr => {
    if (pos >= tokens.length) fail("a ) is missing");
    const t = tokens[pos++];
    if (t === "(") {
      const list: LispExpr[] = [];
      while (tokens[pos] !== ")") list.push(read());
      pos++;
      if (!list.length) fail("() is empty");
      return list as [LispExpr, ...LispExpr[]];
    }
    if (t === ")") fail("a ( is missing");
    if (t.length > 1 && t.startsWith('"') && t.endsWith('"')) return lit(t);
    return NUMBER.test(t) ? Number(t) : t;
  };
  const expr = read();
  if (pos < tokens.length) fail("one expression at a time");
  return expr;
}

// ---- evaluation ----

type Fn = (...args: LispValue[]) => LispValue;

const asNum = (v: LispValue, what: string): number =>
  typeof v === "number" ? v : fail(`${what} wants numbers`);

export const truthy = (v: LispValue): boolean => v !== false && v !== 0;

const arith =
  (op: (a: number, b: number) => number, start: number): Fn =>
  (...args) => {
    if (!args.length) return start;
    return args.map((v) => asNum(v, "arithmetic")).reduce((a, b) => op(a, b));
  };

/** `(- x)` negates; `(- a b c)` subtracts. Same for `/` (division by zero fails). */
const chain =
  (op: (a: number, b: number) => number, unit: number): Fn =>
  (...args) => {
    const ns = args.map((v) => asNum(v, "arithmetic"));
    if (!ns.length) return unit;
    if (ns.length === 1) return op(unit, ns[0]!);
    return ns.reduce((a, b) => {
      if (op === divide && b === 0) fail("division by zero");
      return op(a, b);
    });
  };

const divide = (a: number, b: number): number => a / b;

const compare =
  (op: (a: number, b: number) => boolean, sign: string): Fn =>
  (...args) => {
    if (args.length < 2) fail(`${sign} wants two numbers`);
    for (let i = 0; i + 1 < args.length; i++) {
      const a = asNum(args[i]!, "comparison");
      const b = asNum(args[i + 1]!, "comparison");
      if (!op(a, b)) return false;
    }
    return true;
  };

// `=` and `!=` also take words: `(= x "a")` is how a filter reads one word.
const compareEq =
  (op: (a: LispValue, b: LispValue) => boolean): Fn =>
  (...args) => {
    if (args.length < 2) return true;
    for (let i = 0; i + 1 < args.length; i++) {
      if (!op(args[i]!, args[i + 1]!)) return false;
    }
    return true;
  };

const one =
  (f: (x: number) => number): Fn =>
  (x) =>
    f(asNum(x, "arithmetic"));

const BUILTINS: Record<string, Fn> = {
  "+": arith((a, b) => a + b, 0),
  "-": chain((a, b) => a - b, 0),
  "*": arith((a, b) => a * b, 1),
  "/": chain(divide, 1),
  "%": (a, b) => {
    if (a === undefined || b === undefined) fail("% wants two numbers");
    return asNum(a, "arithmetic") % asNum(b, "arithmetic");
  },
  min: (...args) => Math.min(...args.map((v) => asNum(v, "min"))),
  max: (...args) => Math.max(...args.map((v) => asNum(v, "max"))),
  abs: one(Math.abs),
  floor: one(Math.floor),
  ceil: one(Math.ceil),
  round: one(Math.round),
  sqrt: (x) => {
    const n = asNum(x, "sqrt");
    return n < 0 ? fail("sqrt of a negative") : Math.sqrt(n);
  },
  pow: (a, b) => {
    if (a === undefined || b === undefined) fail("pow wants two numbers");
    return Math.pow(asNum(a, "pow"), asNum(b, "pow"));
  },
  "<": compare((a, b) => a < b, "<"),
  ">": compare((a, b) => a > b, ">"),
  ">=": compare((a, b) => a >= b, ">="),
  "<=": compare((a, b) => a <= b, "<="),
  "=": compareEq((a, b) => a === b),
  "!=": compareEq((a, b) => a !== b),
  not: (x) => !truthy(x),
  // the joins of tests: (and (> x 0) (< x 10)), (or (= x "a") (= x "b"))
  and: (...args) => args.every((v) => truthy(v)),
  or: (...args) => args.some((v) => truthy(v)),
  // a word out of an object: (get x "age") answers what the key holds
  get: (o, k) => {
    if (typeof o !== "object" || o === null || Array.isArray(o) || isClosure(o))
      return fail("get wants an object");
    if (typeof k !== "string") return fail("get wants a word for its key");
    if (!(k in o)) return fail(`no such key: ${k}`);
    return o[k] as LispValue;
  },
  // the pieces of a flat map: whatever comes in, goes out as the list
  list: (...args) => args,
  // the tools of the algorithms: lengths, sums, slices, lookups — all pure
  len: (x) =>
    typeof x === "string"
      ? x.length
      : Array.isArray(x)
        ? x.length
        : typeof x === "object" && x !== null && !isClosure(x)
          ? Object.keys(x).length
          : fail("len wants a list, a word or an object"),
  sum: (xs) => {
    if (!Array.isArray(xs)) return fail("sum wants a list");
    return xs.reduce<number>((a, v) => a + asNum(v, "sum"), 0);
  },
  nth: (xs, i) => {
    if (!Array.isArray(xs)) return fail("nth wants a list");
    if (typeof i !== "number" || !Number.isInteger(i))
      return fail("nth wants a number for its place");
    if (i < 0 || i >= xs.length) return fail("nth is outside the list");
    return xs[i]!;
  },
  take: (xs, n) => {
    if (!Array.isArray(xs)) return fail("take wants a list");
    if (typeof n !== "number" || n < 0)
      return fail("take wants a count of 0 or more");
    return xs.slice(0, n);
  },
  drop: (xs, n) => {
    if (!Array.isArray(xs)) return fail("drop wants a list");
    if (typeof n !== "number" || n < 0)
      return fail("drop wants a count of 0 or more");
    return xs.slice(n);
  },
  rev: (x) => {
    if (typeof x === "string") return [...x].reverse().join("");
    if (!Array.isArray(x)) return fail("rev wants a list or a word");
    return [...x].reverse();
  },
  cat: (a, b) => {
    if (!Array.isArray(a) || !Array.isArray(b))
      return fail("cat wants two lists");
    return [...a, ...b];
  },
  has: (o, k) => {
    if (typeof o !== "object" || o === null || Array.isArray(o) || isClosure(o))
      return fail("has wants an object");
    if (typeof k !== "string") return fail("has wants a word for its key");
    return k in o;
  },
  keys: (o) => {
    if (typeof o !== "object" || o === null || Array.isArray(o) || isClosure(o))
      return fail("keys wants an object");
    return Object.keys(o);
  },
  // a copy of the list with one box changed — the original stays as it was
  put: (xs, i, v) => {
    if (!Array.isArray(xs)) return fail("put wants a list");
    if (typeof i !== "number" || !Number.isInteger(i))
      return fail("put wants a number for its place");
    if (i < 0 || i >= xs.length) return fail("put is outside the list");
    return xs.map((old, k) => (k === i ? v : old));
  },
  // two boxes exchanged, as a new list — the swap the sorting demos draw
  swap: (xs, i, j) => {
    if (!Array.isArray(xs)) return fail("swap wants a list");
    if (
      typeof i !== "number" ||
      !Number.isInteger(i) ||
      typeof j !== "number" ||
      !Number.isInteger(j)
    )
      return fail("swap wants numbers for its places");
    if (i < 0 || i >= xs.length || j < 0 || j >= xs.length)
      return fail("swap is outside the list");
    return xs.map((old, k) => (k === i ? xs[j] : k === j ? xs[i] : old));
  },
  // the body of a loop: f folds v into itself, n times over
  repeat: (n, f, v) => {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0)
      return fail("repeat wants a count of 0 or more");
    if (n > 10000) return fail("repeat goes up to 10000 times");
    if (!isClosure(f)) return fail("repeat wants a function");
    let out = v;
    for (let k = 0; k < n; k++) out = applyClosure(f, [out]);
    return out;
  },
  // the walk with memory: f folds every box into what the walk carries
  fold: (xs, init, f) => {
    if (!Array.isArray(xs)) return fail("fold wants a list");
    if (!isClosure(f)) return fail("fold wants a function");
    let acc = init;
    for (const x of xs) acc = applyClosure(f, [acc, x]);
    return acc;
  },
};

/** Applies a function value to its arguments: every name bound, the body run.
    A scheme-composed function cannot run here — the plot's engine calls it. */
function applyClosure(f: Closure, args: LispValue[]): LispValue {
  if (f.graph)
    fail("call a composed function with a Call block, not from text");
  if (args.length !== f.params.length)
    fail(`the function wants ${f.params.length}, got ${args.length}`);
  const env = { ...f.env };
  f.params.forEach((p, i) => {
    env[p] = args[i]!;
  });
  return evaluate(f.body, env);
}

/** The names a body uses: its words, quotes left out. */
export function namesOf(expr: LispExpr): Set<string> {
  const out = new Set<string>();
  const walk = (x: LispExpr): void => {
    if (typeof x === "string") out.add(x);
    else if (Array.isArray(x)) for (const a of x) walk(a);
  };
  walk(expr);
  return out;
}

/** Evaluates one parsed expression against `env` (the names a node gives). */
export function evaluate(
  expr: LispExpr,
  env: Record<string, LispValue>,
): LispValue {
  if (typeof expr === "number") return expr;
  if (isLit(expr)) return expr.lit;
  if (typeof expr === "string") {
    if (expr === "true") return true;
    if (expr === "false") return false;
    if (expr in env) return env[expr]!;
    fail(`no such name: ${expr}`);
  }
  const [head, ...args] = expr;
  const name: string =
    typeof head === "string" ? head : fail("a call starts with a name");
  if (name === "if") {
    if (!args.length) fail("if wants a condition");
    return truthy(evaluate(args[0]!, env))
      ? args[1] !== undefined
        ? evaluate(args[1], env)
        : true
      : args[2] !== undefined
        ? evaluate(args[2], env)
        : false;
  }
  // a function written on the spot: (fn (a b) …) is a value like any other
  if (name === "fn") {
    const ps = args[0];
    if (!args.length || !Array.isArray(ps))
      return fail("(fn wants its names in a list, then a body)");
    const params = ps.map((p) =>
      typeof p === "string" ? p : fail("the names of a fn are words"),
    );
    if (!params.length) fail("a fn wants at least one name");
    if (args[1] === undefined) return fail("a fn wants a body");
    return { params, body: args[1], env: { ...env } };
  }
  if (name === "and") {
    for (const a of args) if (!truthy(evaluate(a, env))) return false;
    return true;
  }
  if (name === "or") {
    for (const a of args) if (truthy(evaluate(a, env))) return true;
    return false;
  }
  // a name holding a function calls it: `(f 21)` where f is a Closure
  const held = name in env ? env[name] : undefined;
  if (isClosure(held))
    return applyClosure(
      held,
      args.map((a) => evaluate(a, env)),
    );
  const f = BUILTINS[name];
  if (!f) fail(`no such call: ${name}`);
  return f(...args.map((a) => evaluate(a, env)));
}

/** Parses and evaluates `src` (the expression a node holds). */
export function evalLisp(
  src: string,
  env: Record<string, LispValue>,
): LispValue {
  return evaluate(parse(src), env);
}

/** The error message of a failed body, for the plot to show. */
export const why = (e: unknown): string =>
  e instanceof LispError
    ? e.message
    : e instanceof Error
      ? e.message
      : "failed";
