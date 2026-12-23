/**
 * The one small template of the slides, taken through the real compiler, and
 * the lines of the compiler the slides show. Nothing here is retyped from a
 * picture: `tests/slides.test.ts` looks every listing up in the sources.
 */
import type { Patch } from "../../../../framework/client/src/runtime/vnode.ts";
import { toHtml } from "../../../../framework/client/src/runtime/vnode.ts";
import {
  type Token,
  tokenize,
} from "../../../../framework/client/src/template/expr.ts";
import type { Span } from "./deck.ts";
import { runnable } from "./run.ts";
import { unitOf } from "./unit.ts";

export const SOURCE = "p Hello, {name}";

export const unit = unitOf(0, "hello.pavlus", SOURCE);

const [tag, text, hole] = unit.chunks;
export const TAG: Span = [tag.from, tag.to];
export const TEXT: Span = [text.from, text.to];
export const HOLE: Span = [hole.from, hole.to];
/** What is between the brackets. */
export const NAME: Span = [hole.from + 1, hole.to - 1];

const start = { line: 1, col: 1 };
export const TOKENS: Token[] = hole.exprs[0].toks;
export const LONGER = "user.name";
export const LONGER_TOKENS: Token[] = tokenize(LONGER, start);

const machine = runnable([unit]);
/** What the generated `render` makes of a name, as HTML. */
export const page = (name: string): string => toHtml(machine.render({ name }));
/** What the generated `diff` says when the name changes. */
export const change = (prev: string, next: string): Patch[] =>
  machine.diff({ name: prev }, { name: next }).patches;

/** Lines of the compiler. `…` stands for something left out. */
export interface Listing {
  file: string;
  lines: string[];
}

const client = "framework/client/src";

export const READ_TAG: Listing = {
  file: `${client}/template/parser.ts`,
  lines: [
    "const tagM = /^[A-Za-z][\\w-]*/.exec(text);",
    "tag = tagM[0];",
    "i = tag.length;",
    "const inline = rest.trim();",
  ],
};

export const READ_TEXT: Listing = {
  file: `${client}/template/parser.ts`,
  lines: [
    "for (let i = 0; i < text.length; i++) {",
    "  const c = text[i];",
    '  if (c === "{") {',
    "    const close = matchBrace(text, i, line);",
    "    if (lit) parts.push(lit);",
    '    lit = "";',
    "    parts.push(parseExpr(",
    "      text.slice(i + 1, close), …));",
    "    i = close;",
    "  } else lit += c;",
    "}",
  ],
};

export const READ_TOKEN: Listing = {
  file: `${client}/template/expr.ts`,
  lines: [
    "/\\s/.test(c)",
    "/[0-9]/.test(c)",
    "c === '\"' || c === \"'\"",
    "/[A-Za-z_$]/.test(c)",
    "/^[\\w$]+/.exec(src.slice(i))",
  ],
};

export const WRITE_TEXT: Listing = {
  file: `${client}/compiler/emit/expr.ts`,
  lines: [
    "const items = parts.map((p) =>",
    "  isStr(p)",
    "    ? json(p)",
    '    : `${this.h("toText")}(${this.expr(p, …)})`,',
    ");",
    'return items.join(" + ");',
  ],
};

export const LISTINGS = [READ_TAG, READ_TEXT, READ_TOKEN, WRITE_TEXT];
