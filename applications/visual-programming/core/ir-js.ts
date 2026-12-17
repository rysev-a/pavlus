// The core as JavaScript: the first backend, and the one that runs where the
// plot lives. Every form prints as the expression it is; the three walks
// print as the array idioms a reader expects (map, filter, flatMap, reduce),
// and the counted loop borrows a five-line helper. A program hoists the
// names the walk gave to consts, so what the learner reads is plain
// JavaScript — the very code their boxes were.

import type { Ir, IrOp } from "./ir.ts";

/** The helpers a program may ask for, printed once above the code. */
const HELPERS: Record<string, string> = {
  loop: `const __loop = (n, s, f) => {
  for (let i = 0; i < n; i++) s = f(s);
  return s;
};`,
  sum: `const __sum = (xs) =>
  xs.reduce((a, x) => a + (typeof x === "number" ? x : Number(x) || 0), 0);`,
  sort: `const __sort = (xs, f) =>
  [...xs].sort(
    f ??
      ((a, b) =>
        typeof a === "number" && typeof b === "number"
          ? a - b
          : String(a) < String(b)
            ? -1
            : String(a) > String(b)
              ? 1
              : 0),
  );`,
};

const OP_JS: Record<IrOp, (a: string[]) => string> = {
  add: ([a, b]) => `(${a} + ${b})`,
  sub: ([a, b]) => `(${a} - ${b})`,
  mul: ([a, b]) => `(${a} * ${b})`,
  div: ([a, b]) => `(${a} / ${b})`,
  mod: ([a, b]) => `(${a} % ${b})`,
  min: ([a, b]) => `Math.min(${a}, ${b})`,
  max: ([a, b]) => `Math.max(${a}, ${b})`,
  gt: ([a, b]) => `(${a} > ${b})`,
  lt: ([a, b]) => `(${a} < ${b})`,
  eq: ([a, b]) => `(${a} === ${b})`,
  and: ([a, b]) => `(${a} && ${b})`,
  or: ([a, b]) => `(${a} || ${b})`,
  not: ([a]) => `(!${a})`,
  len: ([a]) => `${a}.length`,
  sum: ([a]) => `__sum(${a})`,
  cat: ([a, b]) => `[...${a}, ...${b}]`,
  take: ([a, b]) => `${a}.slice(0, ${b})`,
  item: ([a, b]) => `${a}[${b}]`,
  put: ([a, b, c]) => `${a}.map((v, i) => (i === ${b} ? ${c} : v))`,
  join: ([a, b]) => `${a}.join(${b})`,
  split: ([a, b]) => `${a}.split(${b})`,
  slice: ([a, b, c]) => (c ? `${a}.slice(${b}, ${c})` : `${a}.slice(${b})`),
  sort: ([a, b]) => `__sort(${a}${b ? `, ${b}` : ""})`,
};

const isIdent = (s: string): boolean => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);

/** One expression as JavaScript. `need` collects the helpers used, so a
    program can print them once above the code. */
const exprJs = (ir: Ir, need: Set<string>): string => {
  switch (ir.k) {
    case "lit":
      return JSON.stringify(ir.v);
    case "ref":
      return ir.name;
    case "list":
      return `[${ir.items.map((x) => exprJs(x, need)).join(", ")}]`;
    case "obj":
      return `{ ${ir.fields
        .map(([k, v]) => `${JSON.stringify(k)}: ${exprJs(v, need)}`)
        .join(", ")} }`;
    case "get":
      return isIdent(ir.field)
        ? `${exprJs(ir.of, need)}.${ir.field}`
        : `${exprJs(ir.of, need)}[${JSON.stringify(ir.field)}]`;
    case "let":
      // an expression still needs a name in JavaScript, so it borrows a
      // call of its own — a program hoists these to plain consts instead
      return `(() => {
  const ${ir.name} = ${exprJs(ir.value, need)};
  return ${exprJs(ir.body, need)};
})()`;
    case "lambda":
      return `((${ir.params.map((p) => p.name).join(", ")}) => ${exprJs(ir.body, need)})`;
    case "op": {
      if (ir.op === "sum") need.add("sum");
      if (ir.op === "sort") need.add("sort");
      return OP_JS[ir.op](ir.args.map((a) => exprJs(a, need)));
    }
    case "call":
      return `${exprJs(ir.fn, need)}(${ir.args
        .map((a) => exprJs(a, need))
        .join(", ")})`;
    case "if":
      return `(${exprJs(ir.cond, need)} ? ${exprJs(ir.then, need)} : ${exprJs(
        ir.else,
        need,
      )})`;
    case "map":
      return `${exprJs(ir.list, need)}.map((${ir.item}) => ${exprJs(ir.body, need)})`;
    case "filter":
      return `${exprJs(ir.list, need)}.filter((${ir.item}) => ${exprJs(
        ir.body,
        need,
      )})`;
    case "flat":
      return `${exprJs(ir.list, need)}.flatMap((${ir.item}) => ${exprJs(
        ir.body,
        need,
      )})`;
    case "fold":
      return `${exprJs(ir.list, need)}.reduce((${ir.acc}, ${ir.item}) => ${exprJs(
        ir.body,
        need,
      )}, ${exprJs(ir.init, need)})`;
    case "loop":
      need.add("loop");
      return `__loop(${exprJs(ir.count, need)}, ${exprJs(ir.init, need)}, (${
        ir.state
      }) => ${exprJs(ir.body, need)})`;
  }
};

/** The whole program as JavaScript: the names hoisted to consts, the
    helpers it used printed once above, `return` at the end — ready to read,
    ready to run. */
export const irJs = (ir: Ir): string => {
  const need = new Set<string>();
  const lines: string[] = [];
  const walk = (x: Ir): string => {
    if (x.k === "let") {
      lines.push(`const ${x.name} = ${exprJs(x.value, need)};`);
      return walk(x.body);
    }
    return exprJs(x, need);
  };
  const last = walk(ir);
  const code = [...lines, `return ${last};`].join("\n");
  const pre = [...need].map((h) => HELPERS[h]!);
  return [...pre, code].filter(Boolean).join("\n");
};

/** One expression as JavaScript — for showing the code of a single block. */
export const irExpr = (ir: Ir): string => {
  const need = new Set<string>();
  return exprJs(ir, need);
};
