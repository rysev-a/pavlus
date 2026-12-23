/**
 * The templates of the two decks about ids, taken through the real compiler:
 * a text with a blank, and an `if` between a span and a text.
 */
import * as runtime from "../../../../framework/client/src/runtime/helpers.ts";
import type {
  Patch,
  View,
  VNode,
} from "../../../../framework/client/src/runtime/vnode.ts";
import { toHtml } from "../../../../framework/client/src/runtime/vnode.ts";
import type { Listing } from "./hello.ts";
import type { State } from "./memory.ts";
import { evaluate, runnable } from "./run.ts";
import { type Unit, unitOf } from "./unit.ts";

export interface Compiled {
  template: string;
  unit: Unit;
  view: View;
  html(state: State, markers?: boolean): string;
  diff(prev: State, next: State): Patch[];
}

export function compiled(template: string): Compiled {
  const unit = unitOf(0, "ids.pavlus", template);
  const machine = runnable([unit]);
  const view: View = {
    render: (state, ids, messages) => machine.render(state, ids, messages),
    diff: (prev, next) => machine.diff(prev, next).patches,
  };
  return {
    template,
    unit,
    view,
    html: (state) => toHtml(machine.render(state)),
    diff: view.diff,
  };
}

/** The generated code as it is, without the calls that record a run. */
export function plainView(c: Compiled): View {
  const helpers: Record<string, unknown> = { ...runtime };
  const names = Object.keys(helpers);
  const body = c.unit.code.map((l) => l.text).join("\n");
  return evaluate(
    names,
    `${body}\nreturn { render, diff };`,
  )(...names.map((n) => helpers[n])) as View;
}

/* -------------------------------------------------- the life of an id, "3" */

/** Without a bar, `User` is a tag. */
export const TYPED = compiled("p\n  span Text\n  User {name}");
export const USER = compiled("p\n  span Text\n  | User {name}");

/** The same text in a list, and the whole template as a child of another. */
export const LIST = compiled(
  "p\n  span Text\n  for user in users key user.id\n    | User {user.name}",
);
export const PARENT = compiled("main\n  +{card}#one(name=name)");

const idsIn = (nodes: VNode[]): string[] =>
  nodes.flatMap((n) => [
    ...(n.id !== undefined ? [n.id] : []),
    ...(n.t === "el" ? idsIn(n.children) : []),
  ]);
export const ids = (c: Compiled, state: State): string[] =>
  idsIn(c.view.render(state));

/** The object the parser returns, without its empty fields. */
export const USER_AST = [
  '{ type: "element", nid: 0, tag: "«p»",',
  "  children: [",
  '    { type: "element", nid: 1, tag: "«span»",',
  "      children: [",
  '        { type: "text", nid: 2, parts: ["«text»"] } ] },',
  '    { type: "text", nid: ‹3›,',
  '      parts: ["«user»", { k: "id", name: "«name»" }] } ] }',
];
export const USER_RENDER = [
  'function render(state, idSuffix = "", …) {',
  "  const nodes = [];",
  "  const pChildren = [];",
  "  const spanChildren = [];",
  '  spanChildren.push({ t: "text", text: "«text»" });',
  "  …",
  '  pChildren.push({ t: "text",',
  '    id: idSuffix + "‹3›",',
  '    text: "«user»" + toText(state.«name») });',
  "  …",
  "  return nodes;",
  "}",
];
export const USER_DIFF = [
  'function diff(prev, next, idSuffix = "", …) {',
  "  const patches = [];",
  "  if (prev === next) return patches;",
  "  if (prev.«name» !== next.«name») {",
  '    const prevText = "«user»" + toText(prev.«name»);',
  '    const nextText = "«user»" + toText(next.«name»);',
  "    if (prevText !== nextText)",
  '      patches.push({ op: "text",',
  '        id: idSuffix + "‹3›", text: nextText });',
  "  }",
  "  return patches;",
  "}",
];
/** What `render({ name: "Ann" })` returns, without its empty fields. */
export const USER_NOTES = [
  '[{ t: "el", tag: "«p»",',
  "   children: [",
  '     { t: "el", tag: "«span»",',
  '       children: [{ t: "text", text: "«text»" }] },',
  '     { t: "text", id: "‹3›", text: "«user»Ann" } ] }]',
];
/** In a list each row puts its key in front. */
export const LIST_SUFFIX = [
  "const userKey = String((user)?.id);",
  'const userSuffix = idSuffix + "#" + userKey;',
  'pChildren.push({ t: "text", id: userSuffix + "‹4›", … });',
];

/* ------------------------------------------------------- an if, two markers */

export const SHOW = compiled(
  "p\n  span text\n  if isShow\n    {userName}\n  {productName}",
);
export const SHOW_STATE = {
  isShow: false,
  userName: "Ann",
  productName: "Tea",
};

export const SHOW_RENDER = [
  'pChildren.push({ t: "marker", id: idSuffix + "‹3s›" });',
  "if (state.«show») {",
  '  pChildren.push({ t: "text",',
  '    id: idSuffix + "‹4›", text: "" + toText(state.«user») });',
  "}",
  'pChildren.push({ t: "marker", id: idSuffix + "‹3e›" });',
  'pChildren.push({ t: "text",',
  '  id: idSuffix + "‹5›", text: "" + toText(state.«product») });',
];
export const SHOW_SWITCH = [
  "const prevBranch = prev.«show» ? 0 : -1;",
  "const nextBranch = next.«show» ? 0 : -1;",
  "if (prevBranch !== nextBranch) {",
  '  if (prevBranch !== -1) patches.push({ op: "clear",',
  '    from: idSuffix + "‹3s›", to: idSuffix + "‹3e›" });',
  "  if (nextBranch !== -1) { …",
  '    patches.push({ op: "insert",',
  '      before: idSuffix + "‹3e›", nodes: branchNodes });',
  "  }",
];
export const SHOW_INSIDE = [
  "} else {",
  "  if (nextBranch === 0) {",
  "    if (prev.«user» !== next.«user») { …",
  '      if (prevText !== nextText) patches.push({ op: "text",',
  '        id: idSuffix + "‹4›", text: nextText });',
  "    }",
  "  }",
  "}",
];
export const SHOW_LAST = [
  "if (prev.«show» !== next.«show» ||",
  "    prev.«user» !== next.«user») { … }",
  "if (prev.«product» !== next.«product») { …",
  '  if (prevText !== nextText) patches.push({ op: "text",',
  '    id: idSuffix + "‹5›", text: nextText });',
  "}",
];

/* ---------------------------------------------------- lines of the framework */

const client = "framework/client/src";
export const COUNT: Listing = {
  file: `${client}/template/parser.ts`,
  lines: ["nid: this.nid++,"],
};
export const TAG_FIRST: Listing = {
  file: `${client}/template/parser.ts`,
  lines: ["const tagM = /^[A-Za-z][\\w-]*/.exec(text);"],
};
export const WHO: Listing = {
  file: `${client}/compiler/emit/render.ts`,
  lines: [
    "const dynamic = n.parts.some((p) => !isStr(p));",
    'const id = dynamic ? `id: ${this.id(n.nid, "", ctx)}, ` : "";',
  ],
};
export const REMEMBER: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["if (v.id !== undefined)", "  this.nodes.set(v.id, node);"],
};
export const BOOK: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["export class IdExample {", "  …", "  readonly nodes = new Map<string, Node>();"],
};
export const FIND: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["const node = this.nodes.get(p.id)!;", "….textContent = p.text;"],
};
export const FORGET: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["const removed = from.nextSibling;", "…", "this.nodes.delete(id);"],
};
export const MARKER: Listing = {
  file: `${client}/plugins/dom/mod.ts`,
  lines: ['else if (v.t === "marker") node = this.doc.createComment("");'],
};
export const IDS_LISTINGS = [
  COUNT,
  TAG_FIRST,
  WHO,
  REMEMBER,
  BOOK,
  FIND,
  FORGET,
  MARKER,
];
