/** One template taken apart: lines, chunks, nodes, reads and code. */
import { nodeDeps } from "../../../../framework/client/src/compiler/analyze.ts";
import type {
  Expr,
  Node,
  Part,
  TemplateAst,
} from "../../../../framework/client/src/template/ast.ts";
import { parse } from "../../../../framework/client/src/template/parser.ts";
import { type CodeLine, emit, exprPaths } from "./emit.ts";
import { type Chunk, type ScanLine, scan } from "./scan.ts";

/** A value in a field of a node: one chunk of the template ended up in it. */
export interface Item {
  /** Field path inside the node: `tag`, `attrs[0]`, `parts[1]`. */
  path: string;
  /** The field the item is listed under: `attrs`. */
  group: string;
  /** Text before the value: the name of an attribute, event or prop. */
  label: string;
  value: Part[] | null;
  exprs: Expr[];
  kind: "static" | "dynamic" | "event" | "block" | "comp";
  /** The value as the AST holds it. */
  raw: unknown;
  chunks: number[];
}

export interface NodeInfo {
  node: Node;
  nid: number;
  line: number;
  parent: number | null;
  /** For a child of an `if`: the branch it is in. */
  branch: number | null;
  depth: number;
  children: number[];
  items: Item[];
  reads: string[];
}

export interface Unit {
  index: number;
  name: string;
  source: string;
  ast: TemplateAst;
  lines: ScanLine[];
  chunks: Chunk[];
  nodes: Map<number, NodeInfo>;
  roots: number[];
  code: CodeLine[];
  helpers: string[];
  children: Record<string, number>;
}

/** The state field (or loop variable) an expression starts from. */
export function rootOf(e: Expr): string | null {
  if (e.k === "id") return e.name;
  if (e.k === "member" || e.k === "index") return rootOf(e.obj);
  return null;
}

/** An expression as it is written: `user.name`. */
export function exprText(e: Expr): string {
  switch (e.k) {
    case "lit":
      return e.value === undefined ? "undefined" : JSON.stringify(e.value);
    case "id":
      return e.name;
    case "member":
      return `${exprText(e.obj)}.${e.prop}`;
    case "index":
      return `${exprText(e.obj)}[${exprText(e.index)}]`;
  }
}

const exprsIn = (v: Part[] | null): Expr[] =>
  (v ?? []).filter((p): p is Expr => typeof p !== "string");

function itemsOf(n: Node): Omit<Item, "chunks">[] {
  const items: Omit<Item, "chunks">[] = [];
  const add = (
    group: string,
    path: string,
    kind: Item["kind"],
    raw: unknown,
    value: Part[] | null = null,
    label = "",
    exprs = exprsIn(value),
  ): void => {
    items.push({ group, path, kind, raw, value, label, exprs });
  };
  const dyn = (exprs: Expr[]): Item["kind"] =>
    exprs.length ? "dynamic" : "static";
  switch (n.type) {
    case "text":
      n.parts.forEach((p, i) =>
        add(
          "parts",
          `parts[${i}]`,
          typeof p === "string" ? "static" : "dynamic",
          p,
          [p],
        ),
      );
      break;
    case "element":
      add("tag", "tag", "static", n.tag, [n.tag]);
      n.classes.forEach((c, i) =>
        add("classes", `classes[${i}]`, "static", c, [c]),
      );
      n.toggles.forEach((t, i) =>
        add("toggles", `toggles[${i}]`, "dynamic", t, [t.test], t.name),
      );
      n.attrs.forEach((a, i) =>
        add("attrs", `attrs[${i}]`, dyn(exprsIn(a.value)), a, a.value, a.name),
      );
      n.events.forEach((e, i) =>
        add("events", `events[${i}]`, "event", e, null, e.name, e.args),
      );
      break;
    case "if":
      if (n.match) add("match", "match", "dynamic", n.match, [n.match]);
      n.branches.forEach((b, i) =>
        add(
          "branches",
          `branches[${i}].test`,
          b.test ? "dynamic" : "block",
          b.test,
          b.test ? [b.test] : null,
          n.match
            ? b.test
              ? "case"
              : "_"
            : i === 0
              ? "if"
              : b.test
                ? "else if"
                : "else",
        ),
      );
      break;
    case "for":
      add("item", "item", "block", n.item, [n.item]);
      if (n.index) add("index", "index", "block", n.index, [n.index]);
      add("of", "of", "dynamic", n.of, [n.of]);
      if (n.key) add("key", "key", "dynamic", n.key, [n.key]);
      break;
    case "embed":
      if (n.component)
        add("component", "component", "comp", n.component, [n.component]);
      if (n.dynamic)
        add("dynamic", "dynamic", "dynamic", n.dynamic, [n.dynamic]);
      add("name", "name", "comp", n.name, [n.name]);
      if (n.key) add("key", "key", "dynamic", n.key, [n.key]);
      n.props.forEach((p, i) =>
        "spread" in p
          ? add("props", `props[${i}]`, "dynamic", p, [p.spread], "...")
          : add(
              "props",
              `props[${i}]`,
              dyn(exprsIn(p.value)),
              p,
              p.value,
              p.name,
            ),
      );
      break;
  }
  return items;
}

/** The field item a chunk fills, as the AST counts it. */
export function pathOfChunk(c: Chunk, node: Node): string {
  // text under text: the parser put a "\n" in front, so the pieces shifted
  if (node.type === "text" && node.parts[0] === "\n") {
    const i = /^parts\[(\d+)\]$/.exec(c.field);
    if (i) return `parts[${Number(i[1]) + 1}]`;
  }
  return c.field;
}

/** Compiles a template with the real compiler and lays out what it made. */
export function unitOf(
  index: number,
  name: string,
  source: string,
  children: Record<string, number> = {},
): Unit {
  const ast = parse(source);
  const lines = scan(source);
  const chunks = lines.flatMap((l) => l.chunks);
  const { code, helpers } = emit(ast);
  const nodes = new Map<number, NodeInfo>();
  const visit = (
    list: Node[],
    parent: number | null,
    branch: number | null,
    depth: number,
  ): number[] =>
    list.map((node) => {
      const own = chunks.filter((c) => c.nid === node.nid);
      const info: NodeInfo = {
        node,
        nid: node.nid,
        line:
          node.type === "element" || node.type === "embed"
            ? node.pos.line
            : node.line,
        parent,
        branch,
        depth,
        children: [],
        items: itemsOf(node).map((it) => ({
          ...it,
          chunks: own
            .filter((c) => pathOfChunk(c, node) === it.path)
            .map((c) => c.id),
        })),
        reads: [...nodeDeps(node)],
      };
      nodes.set(node.nid, info);
      if (node.type === "element" || node.type === "for")
        info.children = visit(node.children, node.nid, null, depth + 1);
      else if (node.type === "if")
        info.children = node.branches.flatMap((b, i) =>
          visit(b.children, node.nid, i, depth + 1),
        );
      return node.nid;
    });
  const roots = visit(ast.nodes, null, null, 0);
  return {
    index,
    name,
    source,
    ast,
    lines,
    chunks,
    nodes,
    roots,
    code,
    helpers,
    children,
  };
}

/** Nodes of a unit in source order. */
export const inOrder = (u: Unit): NodeInfo[] =>
  [...u.nodes.values()].sort((a, b) => a.nid - b.nid);

/** What `dep` in the reads of a node comes from: its items, its children. */
export function readSources(
  u: Unit,
  n: NodeInfo,
  dep: string,
): { items: string[]; children: number[] } {
  return {
    items: n.items
      .filter((it) => it.exprs.some((e) => rootOf(e) === dep))
      .map((it) => it.path),
    children: n.children.filter((c) => {
      const own = n.node.type === "for" ? [n.node.item, n.node.index] : [];
      return !own.includes(dep) && u.nodes.get(c)!.reads.includes(dep);
    }),
  };
}

export { exprPaths };
