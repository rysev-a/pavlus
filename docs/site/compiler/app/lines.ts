/**
 * The template of the second deck, taken through the real compiler: a tag, a
 * text and a link side by side in one paragraph. It is compiled as it is, and
 * with one blank in four different places.
 */
import type {
  Patch,
  View,
} from "../../../../framework/client/src/runtime/vnode.ts";
import { toHtml } from "../../../../framework/client/src/runtime/vnode.ts";
import type { Span } from "./deck.ts";
import type { Listing } from "./hello.ts";
import { runnable } from "./run.ts";
import { type Unit, unitOf } from "./unit.ts";

export const PLAIN = `p
  span this is text
  | and this is text
  a(href="/to/something") and this is link`;

/* ------------------------------------------------------------- the symbols */

/** Everything that plays in the deck: the template, and the blank after it. */
export const ACTORS = `${PLAIN}{name}`;
const after = (s: string, from = 0): Span => {
  const i = ACTORS.indexOf(s, from);
  return [i, i + s.length];
};
/** The words of a text without its last one, and the last one. */
const cut = ([from, to]: Span, last: string): { words: Span; last: Span } => ({
  words: [from, to - last.length],
  last: [to - last.length, to],
});
export const P: Span = [0, 1];
export const SPAN = after("span");
export const FIRST = cut(after("this is text"), "text");
export const MIDDLE = cut(after("and this is text"), "text");
const link = after("a(href");
export const A: Span = [link[0], link[0] + 1];
export const HREF = after('href="/to/something"');
export const LAST = cut(after("and this is link"), "link");
export const HOLE = after("{name}");
export const NAME: Span = [HOLE[0] + 1, HOLE[1] - 1];

/* ---------------------------------------------------- where the blank stands */

export interface State {
  name: string;
  url: string;
}
export const stateOf = (name: string): State => ({
  name,
  url: `/${name.toLowerCase()}`,
});

export type Place = "middle" | "first" | "last" | "href";

export interface Variant {
  template: string;
  /** The number of the box that changes. */
  box: number;
  unit: Unit;
  /** The compiled template, as an application gets it. */
  view: View<State>;
  page(name: string): string;
  change(prev: string, next: string): Patch[];
}

function variant(template: string, box: number): Variant {
  const unit = unitOf(0, "lines.pavlus", template);
  const machine = runnable([unit]);
  const view: View<State> = {
    render: (state) => machine.render(state),
    diff: (prev, next) => machine.diff(prev, next).patches,
  };
  return {
    template,
    box,
    unit,
    view,
    page: (name) => toHtml(machine.render(stateOf(name))),
    change: (prev, next) => view.diff(stateOf(prev), stateOf(next)),
  };
}

export const plainUnit = variant(PLAIN, -1);
export const VARIANTS: Record<Place, Variant> = {
  first: variant(PLAIN.replace("span this is text", "span this is {name}"), 2),
  middle: variant(PLAIN.replace("and this is text", "and this is {name}"), 3),
  href: variant(PLAIN.replace('"/to/something"', "url"), 4),
  last: variant(PLAIN.replace("and this is link", "and this is {name}"), 5),
};

/** The same with gaps between the pieces: lines are joined without any. */
export const GAPS = '|  and this is {name}{" "}';
export const spaced = variant(PLAIN.replace("| and this is text", GAPS), 3);

/* ---------------------------------------------------- lines of the compiler */

const client = "framework/client/src";
const parser = `${client}/template/parser.ts`;

/** Which line is inside which. */
export const NEST: Listing = {
  file: parser,
  lines: [
    "while (stack[…].indent >= line.indent)",
    "  stack.pop();",
    "const parent = stack[stack.length - 1];",
    "parent.into.push(node);",
  ],
};
/** A line with a bar is text; one gap after the bar is not a part of it. */
export const BAR: Listing = {
  file: parser,
  lines: [
    'if (t.startsWith("|")) {',
    '  const body = t.slice(t[1] === " " ? 2 : 1);',
  ],
};
export const NUMBER: Listing = { file: parser, lines: ["nid: this.nid++,"] };
export const READS: Listing = {
  file: `${client}/compiler/analyze.ts`,
  lines: [
    'case "text":',
    "  partsIdents(n.parts, s);",
    'case "element":',
    "  listDeps(n.children).forEach((d) => s.add(d));",
  ],
};
export const SKIP: Listing = {
  file: `${client}/compiler/emit/diff.ts`,
  lines: ["const deps = nodeDeps(n);", "if (deps.size === 0) return;"],
};
export const MARK: Listing = {
  file: `${client}/compiler/emit/render.ts`,
  lines: ["const dynamic = n.parts.some((p) => !isStr(p));"],
};
export const NOTE: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["if (v.id !== undefined)", "  this.nodes.set(v.id, node);"],
};
export const APPLY: Listing = {
  file: "docs/site/compiler/frontend/id-example.ts",
  lines: ["const node = this.nodes.get(p.id)!;", "….textContent = p.text;"],
};
export const LINES_LISTINGS = [
  NEST,
  BAR,
  NUMBER,
  READS,
  SKIP,
  MARK,
  NOTE,
  APPLY,
];

/** The generated `diff` without a blank, and with one in the middle text. */
export const PLAIN_DIFF = [
  "function diff(prev, next, …) {",
  "  const patches = [];",
  "  if (prev === next) return patches;",
  "  return patches;",
  "}",
];
export const MIDDLE_DIFF = [
  "function diff(prev, next, …) {",
  "  const patches = [];",
  "  if (prev === next) return patches;",
  "  if (prev.«name» !== next.«name») {",
  '    const prevText = "«words»" + toText(prev.«name»);',
  '    const nextText = "«words»" + toText(next.«name»);',
  "    if (prevText !== nextText)",
  '      patches.push({ op: "text",',
  '        id: idSuffix + "3", text: nextText });',
  "  }",
  "  return patches;",
  "}",
];
