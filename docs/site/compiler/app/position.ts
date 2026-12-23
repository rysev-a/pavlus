/**
 * Compile templates to positional updates. A diff uses only its two input
 * snapshots. The DOM needs no generated ids, markers or persistent index.
 *
 * A place is a way from the root: `[0, 1]` is the second child of the first
 * node. Each order uses the positions left by earlier orders. Within a loop
 * we remove and reorder the old ranges first. We then visit siblings from
 * left to right, counting earlier siblings in `next` and removals in `prev`.
 *
 * All ways an `if` can go from `prev` to `next` are written out when the
 * template is compiled. What goes away is only taken away: nothing in it is
 * compared. What comes is made from `next` alone.
 *
 * Keyed loops and static component references share the same interface.
 * Each child reports its root count and writes orders relative to its start.
 */
import {
  exprIdents,
  listDeps,
  nodeDeps,
} from "../../../../framework/client/src/compiler/analyze.ts";
import { branchTests } from "../../../../framework/client/src/compiler/emit/shared.ts";
import { toText } from "../../../../framework/client/src/runtime/helpers.ts";
import type {
  ElementNode,
  EmbedNode,
  Expr,
  ForNode,
  IfNode,
  Node,
  Part,
  TemplateAst,
} from "../../../../framework/client/src/template/ast.ts";
import { parse } from "../../../../framework/client/src/template/parser.ts";
import { appendAt, embedded, keyed } from "./ranges.ts";
import { evaluate } from "./run.ts";

export type Place = number[];
export type Note =
  | { t: "text"; text: string }
  | {
      t: "el";
      tag: string;
      attrs?: Record<string, string>;
      children: Note[];
    };
export type Order =
  | { op: "text"; at: Place; text: string }
  | { op: "insert"; at: Place; nodes: Note[] }
  /** Move siblings. The destination is measured after lifting the range. */
  | { op: "move"; from: Place; at: Place; count: number }
  | { op: "remove"; at: Place; count: number };

export interface PlaceView {
  size(state: unknown): number;
  render(state: unknown): Note[];
  diff(prev: unknown, next: unknown): Order[];
}

type Side = "state" | "prev" | "next";

/* ------------------------------------------------------------- expressions */

function js(e: Expr, side: Side): string {
  switch (e.k) {
    case "lit":
      return e.value === undefined ? "undefined" : JSON.stringify(e.value);
    case "id":
      return `${side}.${e.name}`;
    case "member":
      return `${js(e.obj, side)}?.${e.prop}`;
    case "index":
      return `${js(e.obj, side)}?.[${js(e.index, side)}]`;
  }
}

const words = (parts: Part[], side: Side): string =>
  parts.every((p) => typeof p === "string")
    ? JSON.stringify(parts.join(""))
    : [
        ...(typeof parts[0] === "string" ? [] : ['""']),
        ...parts.map((p) =>
          typeof p === "string" ? JSON.stringify(p) : `toText(${js(p, side)})`,
        ),
      ].join(" + ");

/** `test ? a : test ? b : otherwise` over the branches of an `if`. */
function choose(
  n: IfNode,
  side: Side,
  values: (string | number)[],
  otherwise: string | number,
): string {
  let code = String(otherwise);
  const tests = branchTests(n, (e) => js(e, side));
  for (let i = n.branches.length - 1; i >= 0; i--) {
    code = tests[i]
      ? `${tests[i]} ? ${values[i]} : ${code}`
      : String(values[i]);
  }
  return code;
}

/* ------------------------------------------------------- counting the nodes */

/** A fixed number of roots plus the fragments whose width depends on state. */
export interface Size {
  fixed: number;
  dynamic: (IfNode | ForNode | EmbedNode)[];
}

const none: Size = { fixed: 0, dynamic: [] };

export function sizeOf(nodes: Node[]): Size {
  const size: Size = { fixed: 0, dynamic: [] };
  for (const n of nodes)
    if (n.type === "element" || n.type === "text") size.fixed++;
    else if (n.type === "if" || n.type === "for" || n.type === "embed")
      size.dynamic.push(n);
    else throw new Error(`no places for "${n.type}" yet`);
  return size;
}

export function count({ fixed, dynamic }: Size, side: Side): string {
  if (!dynamic.length) return String(fixed);
  const sizes = (n: IfNode) => n.branches.map((b) => sizeOf(b.children));
  const [first] = dynamic;
  if (
    dynamic.length === 1 &&
    first.type === "if" &&
    sizes(first).every((s) => !s.dynamic.length)
  )
    return choose(
      first,
      side,
      sizes(first).map((s) => fixed + s.fixed),
      fixed,
    );
  const open = dynamic.map((n) =>
    n.type === "if"
      ? `(${choose(
          n,
          side,
          sizes(n).map((s) => count(s, side)),
          0,
        )})`
      : `part${n.nid}.size(${side})`,
  );
  return [...(fixed ? [fixed] : []), ...open].join(" + ");
}

/* ------------------------------------------------------------- the questions */

/** Both sides compared: `prev.name !== next.name`. */
const differs = (e: Expr): string => `${js(e, "prev")} !== ${js(e, "next")}`;

const holes = (parts: Part[]): Expr[] =>
  parts.filter((p): p is Expr => typeof p !== "string" && p.k !== "lit");

/** How many questions `diff` may ask inside these nodes. */
function questions(nodes: Node[]): number {
  let sum = 0;
  for (const n of nodes)
    if (n.type === "text") sum += holes(n.parts).length;
    else if (n.type === "element") sum += questions(n.children);
    else if (n.type === "if")
      for (const b of n.branches) sum += 1 + questions(b.children);
  return sum;
}

const changes = (nodes: Node[]): boolean =>
  nodes.some((n) => nodeDeps(n).size > 0);

/* ----------------------------------------------------------------- the code */

const deeper = (lines: string[]): string[] => lines.map((l) => `  ${l}`);

/** The notes for `nodes`, one under another. */
function notes(nodes: Node[], side: Side): string[] {
  return nodes.flatMap((n): string[] => {
    if (n.type === "text")
      return [`{ t: "text", text: ${words(n.parts, side)} },`];
    if (n.type === "element")
      return [
        `{ t: "el", tag: ${JSON.stringify(n.tag)},${attributes(n)} children: [`,
        ...deeper(notes(n.children, side)),
        "] },",
      ];
    if (n.type === "for" || n.type === "embed")
      return [`...part${n.nid}.render(${side}),`];
    if (n.type === "if") {
      const out: string[] = [];
      const tests = branchTests(n, (e) => js(e, side));
      n.branches.forEach((b, i) => {
        const head = i === 0 ? "...(" : "] : ";
        out.push(`${head}${tests[i] ? `${tests[i]} ? ` : ""}[`);
        out.push(...deeper(notes(b.children, side)));
      });
      const last = n.branches[n.branches.length - 1];
      return [...out, last.test ? "] : [])," : "]),"];
    }
    throw new Error(`no places for "${n.type}" yet`);
  });
}

function attributes(n: ElementNode): string {
  const open = n.attrs.some((a) => a.value?.some((p) => typeof p !== "string"));
  if (open || n.events.length || n.toggles.length)
    throw new Error("no places for changing attributes and events yet");
  const attrs: Record<string, string> = {};
  if (n.classes.length) attrs.class = n.classes.join(" ");
  for (const a of n.attrs) attrs[a.name] = (a.value ?? []).join("");
  return Object.keys(attrs).length ? ` attrs: ${JSON.stringify(attrs)},` : "";
}

/** `parent` is the way to the parent, `before` what stands in front there. */
function updates(nodes: Node[], parent: string[], before: Size): string[] {
  const here: Size = { fixed: before.fixed, dynamic: [...before.dynamic] };
  return nodes.flatMap((n) => {
    const lines = nodeDeps(n).size === 0 ? [] : update(n, parent, here);
    const { fixed, dynamic } = sizeOf([n]);
    here.fixed += fixed;
    here.dynamic.push(...dynamic);
    return lines;
  });
}

function update(n: Node, parent: string[], before: Size): string[] {
  const way = [...parent, count(before, "next")];
  const at = `[${way.join(", ")}]`;
  if (n.type === "text")
    return [
      `if (${holes(n.parts).map(differs).join(" || ")})`,
      `  patches.push({ op: "text", at: ${at}, text: ${words(n.parts, "next")} });`,
    ];
  if (n.type === "element") {
    const inner = updates(n.children, way, none);
    const reads = [...nodeDeps(n)];
    // one question for the whole element pays off only if it saves others
    if (questions(n.children) <= reads.length) return inner;
    return [
      `if (${reads.map((r) => `prev.${r} !== next.${r}`).join(" || ")}) {`,
      ...deeper(inner),
      "}",
    ];
  }
  if (n.type === "for" || n.type === "embed") {
    const changed = [...nodeDeps(n)]
      .map((k) => `prev.${k} !== next.${k}`)
      .join(" || ");
    return [
      `if (${changed})`,
      `  appendAt(patches, ${at}, part${n.nid}.diff(prev, next));`,
    ];
  }
  if (n.type === "if") return story(n, parent, before, at);
  throw new Error(`no places for "${n.type}" yet`);
}

/** All the ways from the old answer to the new one. */
function story(
  n: IfNode,
  parent: string[],
  before: Size,
  at: string,
): string[] {
  const body = (i: number): Node[] => n.branches[i]?.children ?? [];
  const goes = (i: number): string[] => {
    const size = sizeOf(body(i));
    if (size.fixed === 0 && size.dynamic.length === 0) return [];
    return [
      `patches.push({ op: "remove", at: ${at}, count: ${count(size, "prev")} });`,
    ];
  };
  const comes = (i: number): string[] =>
    body(i).length === 0
      ? []
      : [
          `patches.push({ op: "insert", at: ${at}, nodes: [`,
          ...deeper(notes(body(i), "next")),
          "] });",
        ];
  const stays = (i: number): string[] =>
    changes(body(i)) ? updates(body(i), parent, before) : [];

  // one question: four ways, each written out
  if (
    !n.match &&
    (n.branches.length === 1 ||
      (n.branches.length === 2 && !n.branches[1].test))
  ) {
    const test = n.branches[0].test!;
    const [was, is] = [js(test, "prev"), js(test, "next")];
    const out = [
      `if (${was}) {`,
      `  if (${is}) {`,
      ...deeper(deeper(["// stays: look inside", ...stays(0)])),
      "  } else {",
      ...deeper(
        deeper(["// goes: ask nothing inside", ...goes(0), ...comes(1)]),
      ),
      "  }",
      `} else if (${is}) {`,
      ...deeper(["// comes: made from the new data", ...goes(1), ...comes(0)]),
    ];
    const away = stays(1);
    return away.length
      ? [
          ...out,
          "} else {",
          ...deeper(["// stays away: look into the else", ...away]),
          "}",
        ]
      : [...out, "}"];
  }

  const numbers = n.branches.map((_, i) => i);
  const each = (make: (i: number) => string[], side: "was" | "is"): string[] =>
    numbers.flatMap((i) => {
      const lines = make(i);
      return lines.length
        ? [`if (${side} === ${i}) {`, ...deeper(lines), "}"]
        : [];
    });
  return [
    "{",
    `  const was = ${choose(n, "prev", numbers, -1)};`,
    `  const is = ${choose(n, "next", numbers, -1)};`,
    "  if (was !== is) {",
    ...deeper(deeper([...each(goes, "was"), ...each(comes, "is")])),
    "  } else {",
    ...deeper(deeper(each(stays, "is"))),
    "  }",
    "}",
  ];
}

/* ------------------------------------------------------------- the two ends */

export interface PlaceUnit {
  template: string;
  ast: TemplateAst;
  code: string;
  view: PlaceView;
}

function program(nodes: Node[]): string[] {
  return [
    "function render(state) {",
    "  return [",
    ...deeper(deeper(notes(nodes, "state"))),
    "  ];",
    "}",
    "",
    "function diff(prev, next) {",
    "  const patches = [];",
    ...deeper(updates(nodes, [], none)),
    "  return patches;",
    "}",
    "",
    "function size(state) {",
    `  return ${count(sizeOf(nodes), "state")};`,
    "}",
  ];
}

/** Pass a single expression through with its original type. */
function props(n: EmbedNode): string {
  return n.props
    .map((p) => {
      if ("spread" in p) return `...(${js(p.spread, "state")})`;
      const value =
        p.value === null
          ? "true"
          : p.value.length === 1 && typeof p.value[0] !== "string"
            ? js(p.value[0], "state")
            : words(p.value, "state");
      return `${JSON.stringify(p.name)}: ${value}`;
    })
    .join(", ");
}

function loop(n: ForNode): string[] {
  if (!n.key) throw new Error("A positional for loop requires a stable key");
  const reads = listDeps(n.children);
  exprIdents(n.key, reads);
  const fields = [...reads].map((k) => {
    const value =
      k === n.item ? "item" : k === n.index ? "index" : `state.${k}`;
    return `${k}: ${value}`;
  });
  return [
    `const row${n.nid} = (() => {`,
    ...deeper(program(n.children)),
    "  return { render, diff, size };",
    "})();",
    `const part${n.nid} = keyed({`,
    `  items: state => ${js(n.of, "state")} ?? [],`,
    `  scope: (state, item, index) => ({ ${fields.join(", ")} }),`,
    `  key: state => ${js(n.key, "state")},`,
    `}, row${n.nid});`,
    "",
  ];
}

/** Define inner fragments first. The names exist only in the compiled code. */
function fragments(
  nodes: Node[],
  components: Record<string, PlaceView>,
): string[] {
  const inner = (children: Node[]) => fragments(children, components);
  return nodes.flatMap((n) => {
    if (n.type === "element") return inner(n.children);
    if (n.type === "if") return n.branches.flatMap((b) => inner(b.children));
    if (n.type === "for") return [...inner(n.children), ...loop(n)];
    if (n.type !== "embed") return [];
    if (!n.component) throw new Error("Only static components have places");
    if (!Object.hasOwn(components, n.component))
      throw new Error(`Missing component ${n.component}`);
    const key = n.key ? `, state => ${js(n.key, "state")}` : "";
    return [
      `const part${n.nid} = embedded(components.${n.component},`,
      `  state => ({ ${props(n)} })${key});`,
      "",
    ];
  });
}

export function compilePlaces(
  template: string,
  { components = {} }: { components?: Record<string, PlaceView> } = {},
): PlaceUnit {
  const ast = parse(template);
  const code = [
    ...fragments(ast.nodes, components),
    ...program(ast.nodes),
  ].join("\n");
  const view = evaluate(
    ["toText", "appendAt", "embedded", "keyed", "components"],
    `${code}\nreturn { render, diff, size };`,
  )(toText, appendAt, embedded, keyed, components) as PlaceView;
  return { template, ast, code, view };
}

/** Carries the orders out on notes, the way `frontend/place.ts` does it. */
export function carryOut(page: Note[], orders: Order[]): Note[] {
  const root = structuredClone(page);
  const listAt = (at: Place): Note[] => {
    let kids = root;
    for (const i of at.slice(0, -1)) {
      const n = kids[i];
      if (n?.t !== "el") throw new Error(`no element on the way ${at}`);
      kids = n.children;
    }
    return kids;
  };
  for (const o of orders) {
    const kids = listAt(o.at);
    const i = o.at[o.at.length - 1];
    if (o.op === "insert") kids.splice(i, 0, ...structuredClone(o.nodes));
    else if (o.op === "move") {
      const moved = kids.splice(o.from[o.from.length - 1], o.count);
      kids.splice(i, 0, ...moved);
    } else if (o.op === "remove") kids.splice(i, o.count);
    else {
      const n = kids[i];
      if (n?.t !== "text") throw new Error(`no text at ${o.at}`);
      n.text = o.text;
    }
  }
  return root;
}

/** Which fields of the data `run` looks at, in order: `prev.name`. */
export function looks(
  prev: object,
  next: object,
  run: (prev: object, next: object) => unknown,
): string[] {
  const seen: string[] = [];
  const watch = (side: string, data: object): object =>
    new Proxy(data, {
      get(target, key) {
        if (typeof key === "string") seen.push(`${side}.${key}`);
        return Reflect.get(target, key);
      },
    });
  run(watch("prev", prev), watch("next", next));
  return seen;
}
