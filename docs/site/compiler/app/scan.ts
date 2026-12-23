/**
 * Splits a template into chunks, the way `framework/client/src/template/
 * parser.ts` walks over it: one line at a time, and inside a line one piece at
 * a time. The parser keeps no chunks (it writes straight into the AST), so this
 * file remembers what the parser forgets: which characters became which field
 * of which node. `trace.test.ts` holds it to the real parser.
 */
import { stripComment } from "../../../../framework/client/src/template/parser.ts";
import {
  type Token,
  tokenize,
} from "../../../../framework/client/src/template/expr.ts";

/** What a piece means; the colour of the piece everywhere on the page. */
export type Role =
  | "tag"
  | "attr"
  | "text"
  | "hole"
  | "event"
  | "block"
  | "comp"
  | "punct";

export interface Seg {
  text: string;
  role: Role;
}

/** An expression inside a chunk, with its real tokens. */
export interface ExprSrc {
  src: string;
  /** 0-based column in the source line. */
  col: number;
  toks: Token[];
}

export interface Chunk {
  id: number;
  line: number;
  /** 0-based columns in the source line. */
  from: number;
  to: number;
  text: string;
  role: Role;
  segs: Seg[];
  /** The node it belongs to, and the field of it that it fills. */
  nid: number | null;
  field: string;
  exprs: ExprSrc[];
}

export interface ScanLine {
  no: number;
  raw: string;
  indent: number;
  /** What the parser keeps of the line: no comment, no spaces around. */
  text: string;
  kind:
    | "blank"
    | "comment"
    | "import"
    | "if"
    | "match"
    | "case"
    | "else"
    | "for"
    | "text"
    | "outlet"
    | "embed"
    | "element";
  /** The node the line creates or (for `else`) continues. */
  nid: number | null;
  chunks: Chunk[];
}

const VOID_TEXT = { text: "", role: "punct" } as const;

/** Index of the `}` that closes the `{` at `open`. */
function matchBrace(text: string, open: number): number {
  let depth = 0;
  let quote = "";
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return text.length - 1;
}

/** End of an unquoted attribute value. */
function scanBare(text: string, start: number): number {
  let j = start;
  let depth = 0;
  let quote = "";
  for (; j < text.length; j++) {
    const d = text[j];
    if (quote) {
      if (d === "\\") j++;
      else if (d === quote) quote = "";
    } else if (d === '"' || d === "'") quote = d;
    else if (d === "(" || d === "[" || d === "{") depth++;
    else if (d === ")" || d === "]" || d === "}") {
      if (depth === 0) break;
      depth--;
    } else if (depth === 0 && (/\s/.test(d) || d === ",")) break;
  }
  return j;
}

/** Scans the lines of one template. Numbers nodes exactly as the parser does. */
export function scan(source: string): ScanLine[] {
  const out: ScanLine[] = [];
  let nid = 0;
  let cid = 0;
  /** Open `if` nodes by indentation, for `else`, with their branch count. */
  let ifs: { indent: number; nid: number; branches: number }[] = [];
  const matches: {
    indent: number;
    nid: number;
    labels?: number;
    cases: number;
  }[] = [];

  source.split(/\r?\n/).forEach((raw, idx) => {
    const no = idx + 1;
    const indent = raw.length - raw.trimStart().length;
    let t = raw.trim();
    const line: ScanLine = {
      no,
      raw,
      indent,
      text: t,
      kind: "blank",
      nid: null,
      chunks: [],
    };
    out.push(line);
    if (!t) return;
    if (t.startsWith("//")) {
      line.kind = "comment";
      return;
    }
    if (!t.startsWith("|")) t = stripComment(t);
    line.text = t;

    const expr = (from: number, to: number): ExprSrc => {
      const src = t.slice(from, to);
      return {
        src,
        col: indent + from,
        toks: tokenize(src, { line: no, col: indent + from + 1 }),
      };
    };
    const chunk = (
      from: number,
      to: number,
      role: Role,
      field: string,
      owner: number | null,
      more: { exprs?: ExprSrc[]; segs?: Seg[] } = {},
    ): void => {
      const text = t.slice(from, to);
      line.chunks.push({
        id: cid++,
        line: no,
        from: indent + from,
        to: indent + to,
        text,
        role,
        segs: more.segs ?? [{ text, role }],
        nid: owner,
        field,
        exprs: more.exprs ?? [],
      });
    };

    /** The pieces of text with `{holes}`: literals and expressions in turn. */
    const parts = (
      from: number,
      to: number,
    ): { from: number; to: number; hole: boolean }[] => {
      const found: { from: number; to: number; hole: boolean }[] = [];
      let lit = from;
      for (let i = from; i < to; i++) {
        if (t[i] === "\\" && (t[i + 1] === "{" || t[i + 1] === "}")) i++;
        else if (t[i] === "{") {
          if (i > lit) found.push({ from: lit, to: i, hole: false });
          const close = matchBrace(t, i);
          found.push({ from: i, to: close + 1, hole: true });
          i = close;
          lit = close + 1;
        }
      }
      if (to > lit) found.push({ from: lit, to, hole: false });
      return found;
    };

    const textNode = (from: number, to: number): void => {
      const own = nid++;
      parts(from, to).forEach((p, i) => {
        chunk(p.from, p.to, p.hole ? "hole" : "text", `parts[${i}]`, own, {
          exprs: p.hole ? [expr(p.from + 1, p.to - 1)] : [],
        });
      });
    };

    /** `(a=1 b="x {y}" @click=go(item))`: one chunk per entry. */
    const attrs = (
      start: number,
      owner: number,
      field: (name: string, isSpread: boolean) => string,
    ): number => {
      let i = start;
      for (;;) {
        while (i < t.length && (/\s/.test(t[i]) || t[i] === ",")) i++;
        if (i >= t.length) return i;
        if (t[i] === ")") return i + 1;
        const at = i;
        if (t.startsWith("...", i)) {
          const j = scanBare(t, i + 3);
          chunk(at, j, "hole", field("...", true), owner, {
            exprs: [expr(i + 3, j)],
          });
          i = j;
          continue;
        }
        const m = /^[@\w:.\-]+/.exec(t.slice(i));
        if (!m) return t.length;
        const name = m[0];
        const isEvent = name.startsWith("@");
        const nameRole: Role = isEvent ? "event" : "attr";
        i += name.length;
        if (t[i] !== "=") {
          chunk(at, i, nameRole, field(name, false), owner);
          continue;
        }
        i++;
        const head: Seg[] = [
          { text: name, role: nameRole },
          { text: "=", role: "punct" },
        ];
        if (isEvent) {
          const j = scanBare(t, i);
          const e = expr(i, j);
          const open = e.toks.findIndex((k) => k.t === "p" && k.v === "(");
          const cut = open < 0 ? j : i + e.toks[open].pos;
          chunk(at, j, "event", field(name, false), owner, {
            exprs: [e],
            segs: [
              ...head,
              { text: t.slice(i, cut), role: "event" },
              ...(cut < j
                ? [{ text: t.slice(cut, j), role: "hole" as Role }]
                : []),
            ],
          });
          i = j;
        } else if (t[i] === '"' || t[i] === "'") {
          const q = t[i];
          let j = i + 1;
          while (j < t.length && t[j] !== q) j += t[j] === "\\" ? 2 : 1;
          const ps = parts(i + 1, j);
          const dynamic = ps.some((p) => p.hole);
          chunk(
            at,
            j + 1,
            dynamic ? "hole" : "attr",
            field(name, false),
            owner,
            {
              exprs: ps
                .filter((p) => p.hole)
                .map((p) => expr(p.from + 1, p.to - 1)),
              segs: [
                ...head,
                { text: q, role: "punct" },
                ...ps.map((p) => ({
                  text: t.slice(p.from, p.to),
                  role: (p.hole ? "hole" : "text") as Role,
                })),
                { text: q, role: "punct" },
              ],
            },
          );
          i = j + 1;
        } else {
          const brace = t[i] === "{";
          const j = brace ? matchBrace(t, i) + 1 : scanBare(t, i);
          const e = brace ? expr(i + 1, j - 1) : expr(i, j);
          chunk(at, j, "hole", field(name, false), owner, {
            exprs: [e],
            segs: [...head, { text: t.slice(i, j), role: "hole" }],
          });
          i = j;
        }
      }
    };

    let m: RegExpExecArray | null;
    if (
      (m = /^import\s+([A-Za-z_$][\w$]*)\s+from\s+(?:"[^"]+"|'[^']+')$/.exec(t))
    ) {
      line.kind = "import";
      const name = t.indexOf(m[1], 6);
      chunk(0, t.length, "comp", "imports", null, {
        segs: [
          { text: t.slice(0, name), role: "block" },
          { text: m[1], role: "comp" },
          { text: t.slice(name + m[1].length), role: "text" },
        ],
      });
      return;
    }
    ifs = ifs.filter((f) => f.indent <= indent);
    while (matches.length && matches.at(-1)!.indent >= indent) matches.pop();
    const match = matches.at(-1);
    if (match && (match.labels ??= indent) === indent) {
      line.kind = "case";
      line.nid = match.nid;
      const label = t.replace(/:$/, "").trimEnd();
      const path = `branches[${match.cases++}].test`;
      if (label === "_") chunk(0, 1, "block", path, match.nid);
      else
        chunk(0, label.length, "hole", path, match.nid, {
          exprs: [expr(0, label.length)],
        });
    } else if ((m = /^match\s+(.+?):?$/.exec(t))) {
      line.kind = "match";
      line.nid = nid++;
      matches.push({ indent, nid: line.nid, cases: 0 });
      const at = t.indexOf(m[1], 5);
      chunk(0, 5, "block", "type", line.nid);
      chunk(at, at + m[1].length, "hole", "match", line.nid, {
        exprs: [expr(at, at + m[1].length)],
      });
    } else if ((m = /^if\s+(.+?):?$/.exec(t))) {
      line.kind = "if";
      const own = nid++;
      line.nid = own;
      ifs = ifs.filter((f) => f.indent < indent);
      ifs.push({ indent, nid: own, branches: 1 });
      const at = t.indexOf(m[1], 2);
      chunk(0, 2, "block", "type", own);
      chunk(at, at + m[1].length, "hole", "branches[0].test", own, {
        exprs: [expr(at, at + m[1].length)],
      });
    } else if ((m = /^else\s+if\s+(.+?):?$/.exec(t)) || /^else:?$/.test(t)) {
      line.kind = "else";
      const open = ifs.find((f) => f.indent === indent);
      const own = open?.nid ?? null;
      line.nid = own;
      const k = open ? open.branches++ : 0;
      if (m) {
        const at = t.lastIndexOf(m[1]);
        chunk(0, /^else\s+if/.exec(t)![0].length, "block", "type", own);
        chunk(at, at + m[1].length, "hole", `branches[${k}].test`, own, {
          exprs: [expr(at, at + m[1].length)],
        });
      } else chunk(0, 4, "block", `branches[${k}].test`, own);
    } else if ((m = /^for\s+(\w+)(?:\s*,\s*(\w+))?\s+in\s+(.+?):?$/.exec(t))) {
      line.kind = "for";
      const own = nid++;
      line.nid = own;
      const k = /^(.+?)\s+key\s+(.+)$/.exec(m[3]);
      const inAt = /\sin\s/.exec(t)!.index + 1;
      const ofAt = t.indexOf(m[3], inAt + 2);
      const itemAt = t.indexOf(m[1], 3);
      chunk(0, 3, "block", "type", own);
      chunk(itemAt, itemAt + m[1].length, "block", "item", own);
      if (m[2]) {
        const at = t.indexOf(m[2], itemAt + m[1].length);
        chunk(at, at + m[2].length, "block", "index", own);
      }
      const ofEnd = ofAt + (k ? k[1] : m[3]).length;
      chunk(inAt, ofEnd, "hole", "of", own, {
        exprs: [expr(ofAt, ofEnd)],
        segs: [
          { text: t.slice(inAt, ofAt), role: "block" },
          { text: t.slice(ofAt, ofEnd), role: "hole" },
        ],
      });
      if (k) {
        const keyWord = t.indexOf("key", ofEnd);
        const keyAt = ofAt + m[3].length - k[2].length;
        const end = keyAt + k[2].length;
        chunk(keyWord, end, "hole", "key", own, {
          exprs: [expr(keyAt, end)],
          segs: [
            { text: t.slice(keyWord, keyAt), role: "block" },
            { text: t.slice(keyAt, end), role: "hole" },
          ],
        });
      }
    } else if (t.startsWith("|") || t.startsWith("{")) {
      line.kind = "text";
      line.nid = nid;
      const from = t[0] === "{" ? 0 : t[1] === " " ? 2 : 1;
      textNode(from, t.length);
    } else if (/^\+outlet\b/.test(t)) {
      line.kind = "outlet";
      line.nid = nid++;
      chunk(0, t.length, "comp", "type", line.nid);
    } else if (t.startsWith("+")) {
      line.kind = "embed";
      const own = nid++;
      line.nid = own;
      let i = 1;
      if (t[1] === "{") {
        i = matchBrace(t, 1) + 1;
        chunk(0, i, "comp", "dynamic", own, {
          exprs: [expr(2, i - 1)],
          segs: [
            { text: "+", role: "comp" },
            { text: t.slice(1, i), role: "hole" },
          ],
        });
      } else {
        i += /^[A-Za-z_$][\w$]*/.exec(t.slice(1))?.[0].length ?? 0;
        chunk(0, i, "comp", "component", own);
      }
      const name = /^#[A-Za-z_$][\w$]*/.exec(t.slice(i));
      if (name) {
        chunk(i, i + name[0].length, "comp", "name", own);
        i += name[0].length;
      }
      let props = 0;
      if (t[i] === "(")
        attrs(i + 1, own, (n, spread) =>
          n === "key" && !spread ? "key" : `props[${props++}]`,
        );
    } else {
      line.kind = "element";
      const own = nid++;
      line.nid = own;
      let i = 0;
      const tag = /^[A-Za-z][\w-]*/.exec(t);
      if (tag) {
        i = tag[0].length;
        chunk(0, i, "tag", "tag", own);
      }
      const count = { classes: 0, attrs: 0, toggles: 0, events: 0 };
      for (;;) {
        const c = /^([.#])([\w-]+)/.exec(t.slice(i));
        if (!c) break;
        const field =
          c[1] === "."
            ? `classes[${count.classes++}]`
            : `attrs[${count.attrs++}]`;
        chunk(i, i + c[0].length, "attr", field, own);
        i += c[0].length;
      }
      if (t[i] === "(")
        i = attrs(i + 1, own, (n) =>
          n.startsWith("@")
            ? `events[${count.events++}]`
            : n.startsWith("class:")
              ? `toggles[${count.toggles++}]`
              : `attrs[${count.attrs++}]`,
        );
      const rest = t.slice(i);
      if (rest.trim())
        textNode(i + rest.length - rest.trimStart().length, t.length);
    }
  });
  return out;
}

/** A source line as segments: the chunks, and what is between them. */
export function segments(
  line: ScanLine,
): { text: string; role: Role | "comment"; chunk: Chunk | null }[] {
  const out: { text: string; role: Role | "comment"; chunk: Chunk | null }[] =
    [];
  if (line.kind === "comment")
    return [{ text: line.raw, role: "comment", chunk: null }];
  let i = 0;
  for (const c of line.chunks) {
    if (c.from > i)
      out.push({ ...VOID_TEXT, text: line.raw.slice(i, c.from), chunk: null });
    out.push({ text: c.text, role: c.role, chunk: c });
    i = c.to;
  }
  if (i < line.raw.length) {
    const rest = line.raw.slice(i);
    out.push({
      text: rest,
      role: /^\s*\/\//.test(rest) ? "comment" : "punct",
      chunk: null,
    });
  }
  return out;
}
