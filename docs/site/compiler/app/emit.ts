/**
 * Runs the real code generator and remembers, for each line it writes, which
 * node and which field of the node the line is about.
 *
 * The compiler does not offer this, so for the time of one `generate` call its
 * emitter methods are wrapped: each wrapper does what the method does and keeps
 * a note. The generated text is not changed (see `trace.test.ts`).
 */

import { generate } from "../../../../framework/client/src/compiler/codegen.ts";
import { DiffEmitter } from "../../../../framework/client/src/compiler/emit/diff.ts";
import { ExprEmitter } from "../../../../framework/client/src/compiler/emit/expr.ts";
import { RenderEmitter } from "../../../../framework/client/src/compiler/emit/render.ts";
import { Writer } from "../../../../framework/client/src/compiler/emit/writer.ts";
import type {
  Attr,
  ElementNode,
  EventBinding,
  Expr,
  Node,
  TemplateAst,
} from "../../../../framework/client/src/template/ast.ts";

/** A piece of a code line that was made from the data of the template. */
export interface Sub {
  text: string;
  /** The field of the node it was made from; `reads` for a guard. */
  field: string;
}

export interface CodeLine {
  i: number;
  text: string;
  fn: "meta" | "render" | "diff";
  /** The node the line is about. */
  nid: number | null;
  /** The node whose `diff` the line is in (a new item is rendered in `diff`). */
  owner: number | null;
  /** The part of the node's update code: `guard`, `attrs[0]`, `insert`, ... */
  group: string;
  field: string | null;
  subs: Sub[];
}

interface Frame {
  kind: "diff" | "render";
  node: Node;
  field: string | null;
  subs: Sub[];
}

/** Where each expression object of the AST lives: node field path. */
export function exprPaths(ast: TemplateAst): Map<Expr, string> {
  const at = new Map<Expr, string>();
  const walk = (nodes: Node[]): void => {
    for (const n of nodes) {
      if (n.type === "text")
        n.parts.forEach((p, i) => {
          if (typeof p !== "string") at.set(p, `parts[${i}]`);
        });
      else if (n.type === "element") {
        n.attrs.forEach((a, i) => {
          for (const p of a.value ?? [])
            if (typeof p !== "string") at.set(p, `attrs[${i}]`);
        });
        n.toggles.forEach((t, i) => at.set(t.test, `toggles[${i}]`));
        n.events.forEach((e, i) => {
          for (const a of e.args) at.set(a, `events[${i}]`);
        });
        walk(n.children);
      } else if (n.type === "if") {
        if (n.match) at.set(n.match, "match");
        n.branches.forEach((b, i) => {
          if (b.test) at.set(b.test, `branches[${i}].test`);
          walk(b.children);
        });
      } else if (n.type === "for") {
        at.set(n.of, "of");
        if (n.key) at.set(n.key, "key");
        walk(n.children);
      } else if (n.type === "embed") {
        if (n.dynamic) at.set(n.dynamic, "dynamic");
        if (n.key) at.set(n.key, "key");
        n.props.forEach((p, i) => {
          if ("spread" in p) at.set(p.spread, `props[${i}]`);
          else
            for (const v of p.value ?? [])
              if (typeof v !== "string") at.set(v, `props[${i}]`);
        });
      }
    }
  };
  walk(ast.nodes);
  return at;
}

// biome-ignore lint/suspicious/noExplicitAny: the wrapped methods are protected
type Wrapped = any;

/** `generate`, with a note for every line. */
export function emit(ast: TemplateAst): {
  code: CodeLine[];
  helpers: string[];
} {
  const paths = exprPaths(ast);
  const stack: Frame[] = [];
  const notes: { stack: Frame[]; field: string | null }[] = [];
  const top = (): Frame | undefined => stack[stack.length - 1];
  const undo: (() => void)[] = [];
  let depth = 0;

  const wrap = (
    proto: object,
    name: string,
    make: (original: Function) => Function,
  ): void => {
    const p = proto as Wrapped;
    const original = p[name] as Function;
    p[name] = make(original);
    undo.push(() => {
      p[name] = original;
    });
  };
  const framed = (kind: Frame["kind"]) => (original: Function) =>
    function (this: unknown, node: Node, ...rest: unknown[]) {
      stack.push({ kind, node, field: null, subs: [] });
      try {
        return original.call(this, node, ...rest);
      } finally {
        stack.pop();
      }
    };
  /** After the method ran, the lines that follow are about `field`. */
  const about =
    (field: (f: Frame, ...args: Wrapped[]) => string | null) =>
    (original: Function) =>
      function (this: unknown, ...args: unknown[]) {
        const result = original.apply(this, args);
        const f = top();
        const name = f && field(f, ...args);
        if (f && name) f.field = name;
        return result;
      };

  wrap(
    Writer.prototype,
    "line",
    (original) =>
      function (this: unknown, text: string) {
        if (text === "") return original.call(this, text);
        notes.push({ stack: [...stack], field: top()?.field ?? null });
        return original.call(this, `${text}\u0001${notes.length - 1}`);
      },
  );
  wrap(DiffEmitter.prototype, "diffNode", framed("diff"));
  wrap(RenderEmitter.prototype, "renderNode", framed("render"));
  wrap(
    DiffEmitter.prototype,
    "changed",
    (original) =>
      function (this: unknown, ...args: unknown[]) {
        const text = original.apply(this, args) as string;
        const f = top();
        if (f) {
          f.field = "reads";
          f.subs.push({ text, field: "reads" });
        }
        return text;
      },
  );
  wrap(
    ExprEmitter.prototype,
    "expr",
    (original) =>
      function (this: unknown, e: Expr, ...rest: unknown[]) {
        depth++;
        try {
          const text = original.call(this, e, ...rest) as string;
          const field = paths.get(e);
          if (depth === 1 && field) top()?.subs.push({ text, field });
          return text;
        } finally {
          depth--;
        }
      },
  );
  wrap(
    ExprEmitter.prototype,
    "attrValue",
    about((f, a: Attr) =>
      f.node.type === "element" ? `attrs[${f.node.attrs.indexOf(a)}]` : null,
    ),
  );
  wrap(
    ExprEmitter.prototype,
    "classValue",
    about((_f, _el: ElementNode) => "class"),
  );
  wrap(
    ExprEmitter.prototype,
    "payload",
    about((f, e: EventBinding) =>
      f.node.type === "element" ? `events[${f.node.events.indexOf(e)}]` : null,
    ),
  );

  let made: { code: string; helpers: string[] };
  try {
    made = generate(ast);
  } finally {
    for (const u of undo) u();
  }

  let fn: CodeLine["fn"] = "meta";
  const region = new Map<number, string>();
  const code = made.code.split("\n").map((marked, i): CodeLine => {
    const cut = marked.lastIndexOf("\u0001");
    const text = cut < 0 ? marked : marked.slice(0, cut);
    const note = cut < 0 ? null : notes[Number(marked.slice(cut + 1))];
    if (text.startsWith("function render")) fn = "render";
    // the comment above `diff` belongs to it
    if (text.startsWith("/** The DOM patches")) fn = "diff";
    const frames = note?.stack ?? [];
    const own = frames[frames.length - 1];
    const inDiff = frames.filter((f) => f.kind === "diff").pop();
    const owner = inDiff?.node.nid ?? null;
    return {
      i,
      text,
      fn,
      nid: own?.node.nid ?? null,
      owner,
      field: note?.field ?? null,
      group:
        fn === "diff"
          ? groupOf(text.trim(), note?.field ?? null, own, inDiff, region)
          : fn,
      subs: own?.subs ?? [],
    };
  });
  // the `}` that closes an if's swap: its last own line before the guard's
  for (const line of code) {
    if (line.fn !== "diff" || line.group !== "same" || line.text.trim() !== "}")
      continue;
    const later = code.some(
      (l) => l.i > line.i && l.nid === line.nid && l.group === "same",
    );
    if (!later) line.group = "swap";
  }
  // the comment of a node with no guard of its own belongs to what follows it
  for (const line of code) {
    if (line.fn !== "diff" || line.group !== "guard") continue;
    if (!/^\s*\/\/ line /.test(line.text) || line.text.includes("(reads:"))
      continue;
    const next = code[line.i + 1];
    if (next?.nid === line.nid) line.group = next.group;
  }
  return { code, helpers: made.helpers };
}

/** The part of its node's update code a line of `diff` belongs to. */
function groupOf(
  text: string,
  field: string | null,
  own: Frame | undefined,
  inDiff: Frame | undefined,
  region: Map<number, string>,
): string {
  if (!own || !inDiff) return "shell";
  const n = inDiff.node;
  const at = region.get(n.nid);
  if (own.kind === "render") return at ?? "render";
  if (text.startsWith("// line ")) return "guard";
  if (field === "reads") return "guard";
  const to = (g: string): string => {
    region.set(n.nid, g);
    return g;
  };
  switch (n.type) {
    case "text":
      return "text";
    case "element":
      return field ?? "guard";
    case "embed":
      return "child";
    case "outlet":
      return "outlet";
    case "if":
      if (/^const (prev|next)(Branch|Value)/.test(text)) return to("pick");
      if (/^if \(prevBranch\d* !== /.test(text)) return to("swap");
      if (text === "} else {" && at === "swap") return to("same");
      return at ?? "pick";
    case "for":
      if (text.startsWith("diffKeyedList(") || /^\}, \d+\);$/.test(text))
        return to("call");
      if (text.startsWith("remove(key")) return to("remove");
      if (text.startsWith("insert(index")) return to("insert");
      if (text.startsWith("move(key")) return to("move");
      if (text.startsWith("common(")) return to("common");
      return at ?? to("keys");
  }
}
