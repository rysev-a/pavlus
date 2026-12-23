/** Pieces every diagram is made of: source, chips, node cards, code, DOM. */

import type { VNode } from "../../../../framework/client/src/runtime/vnode.ts";
import type {
  Expr,
  Part,
} from "../../../../framework/client/src/template/ast.ts";
import type { CodeLine } from "./emit.ts";
import { type Chunk, segments } from "./scan.ts";
import {
  esc,
  K,
  nameOf,
  patchText,
  type Scene,
  show,
  type Tour,
} from "./tour.ts";
import {
  type Item,
  type NodeInfo,
  pathOfChunk,
  readSources,
  type Unit,
} from "./unit.ts";

/** One step of a tour, asked the questions a diagram asks. */
export class Now {
  readonly t: Tour;
  readonly i: number;
  readonly focus: Set<string>;
  readonly scene: Scene | null;

  constructor(t: Tour, i: number) {
    this.t = t;
    this.i = i;
    this.focus = new Set(t.steps[i].focus);
    this.scene = t.steps[i].scene;
  }
  get step() {
    return this.t.steps[this.i];
  }
  get phase() {
    return this.step.phase;
  }
  /** Parse steps: the template is still being read. */
  get parsing(): boolean {
    return ["split", "tokens", "data"].includes(this.phase);
  }
  has(key: string): boolean {
    const b = this.t.born.get(key);
    return b !== undefined && b <= this.i;
  }
  fresh(key: string): boolean {
    return this.t.born.get(key) === this.i;
  }
  /** Classes of the thing with this key. */
  on(key: string): string {
    return `${this.focus.has(key) ? " is-on" : ""}${this.fresh(key) ? " is-new" : ""}`;
  }
  get unit(): Unit {
    return this.t.units[this.step.unit];
  }
}

const at = (key: string, from: string[] = [], wave = 0): string =>
  `data-k="${esc(key)}"${from.length ? ` data-from="${esc(from.join(" "))}"` : ""}${wave ? ` data-wave="${wave}"` : ""}`;
/** Marks what belongs to a node (and field): pointing at one lights all. */
const of = (u: number, nid: number | null, field = ""): string =>
  nid === null ? "" : ` data-n="${u}:${nid}" data-f="${esc(field)}"`;

/* ------------------------------------------------------------ the template */

export function sourceHtml(n: Now, u: Unit): string {
  const done = (no: number) => n.has(K.line(u.index, no));
  const lines = u.lines.map((l) => {
    const current =
      n.step.unit === u.index &&
      n.step.line === l.no &&
      l.kind !== "comment" &&
      l.kind !== "blank";
    const body = segments(l)
      .map((s) => {
        if (!s.chunk)
          return s.role === "comment"
            ? `<span class="cm">${esc(s.text)}</span>`
            : `<span class="pt">${esc(s.text)}</span>`;
        const ch = s.chunk;
        return `<span class="sp"${of(u.index, ch.nid, ch.field)} ${at(K.src(u.index, ch.id))}>${ch.segs.map((g) => `<span class="r-${g.role}">${esc(g.text)}</span>`).join("")}</span>`;
      })
      .join("");
    return `<div class="sl${current ? " is-cur is-on" : ""}${done(l.no) ? " is-done" : ""}" data-flip data-k="${K.line(u.index, l.no)}"><span class="no">${l.no}</span><span class="tx">${body || " "}</span></div>`;
  });
  return `<div class="src">${lines.join("")}</div>`;
}

/* ------------------------------------------------------- chunks and tokens */

/** What a chunk is called, in the words of the template language. */
export function chunkKind(ch: Chunk): string {
  if (ch.field === "type") return "keyword";
  if (ch.field === "tag") return "tag";
  if (ch.field === "imports") return "import";
  const g = ch.field.replace(/\[.*/, "");
  const names: Record<string, string> = {
    classes: "class",
    attrs: "attribute",
    toggles: "class toggle",
    events: "event",
    parts: ch.role === "hole" ? "hole" : "text",
    branches: ch.exprs.length ? "test" : "keyword",
    match: "subject",
    item: "loop variable",
    index: "index",
    of: "list",
    key: "key",
    component: "component",
    dynamic: "component",
    name: "instance name",
    props: "prop",
  };
  return names[g] ?? g;
}

export const visibleText = (s: string): string =>
  esc(s).replace(/^ | $/g, '<span class="sp-dot">·</span>');

export function chunkHtml(
  n: Now,
  u: Unit,
  ch: Chunk,
  kind = true,
  extra = "",
): string {
  const key = K.chunk(u.index, ch.id);
  if (!n.has(key)) return "";
  return `<span class="pc r-${ch.role}${n.on(key)}${extra}" data-flip${of(u.index, ch.nid, ch.field)} ${at(key, [K.src(u.index, ch.id)])}>${kind ? `<em>${chunkKind(ch)}</em>` : ""}<span class="t">${ch.segs.map((g) => `<span class="r-${g.role}">${visibleText(g.text)}</span>`).join("")}</span></span>`;
}

const TOKEN: Record<string, string> = {
  id: "name",
  num: "number",
  str: "string",
  p: "punctuation",
  eof: "the end",
};

export function tokensHtml(n: Now, u: Unit, ch: Chunk, full = true): string {
  return ch.exprs
    .map((e, ei) => {
      const toks = e.toks
        .map((t, ti) => {
          const key = K.token(u.index, ch.id, ei, ti);
          if (!n.has(key)) return "";
          const text =
            t.t === "eof" ? "eof" : t.t === "str" ? show(t.v) : String(t.v);
          const first = ti === 0 && t.t === "id" && ch.role !== "event";
          return `<span class="tk tk-${t.t}${first ? " is-root" : ""}${n.on(key)}" data-flip title="${TOKEN[t.t]}"${of(u.index, ch.nid, ch.field)} ${at(key, [K.chunk(u.index, ch.id), K.src(u.index, ch.id)])}><b>${esc(text)}</b>${full ? `<em>t: "${t.t}"${t.t === "eof" ? "" : `, pos: ${t.pos}`}</em>` : ""}</span>`;
        })
        .join("");
      return toks ? `<span class="tks">${toks}</span>` : "";
    })
    .join("");
}

/* --------------------------------------------------------------- node data */

export function exprHtml(e: Expr): string {
  switch (e.k) {
    case "lit":
      return `<span class="ex ex-lit"><i>lit</i>${esc(show(e.value))}</span>`;
    case "id":
      return `<span class="ex ex-id"><i>id</i>${esc(e.name)}</span>`;
    case "member":
      return `<span class="ex"><i>member</i>${exprHtml(e.obj)}<b>.${esc(e.prop)}</b></span>`;
    case "index":
      return `<span class="ex"><i>index</i>${exprHtml(e.obj)}<b>[${exprHtml(e.index)}]</b></span>`;
  }
}

const partHtml = (p: Part): string =>
  typeof p === "string"
    ? `<span class="str">${esc(show(p))}</span>`
    : exprHtml(p);

function itemValue(it: Item): string {
  if (it.kind === "event") {
    const e = it.raw as {
      msg: string;
      args: Expr[];
      prevent: boolean;
      stop: boolean;
    };
    return `<b>${esc(it.label)}</b><span class="to">→</span><span class="str">"${esc(e.msg)}"</span>${e.args.map(exprHtml).join("")}${e.prevent ? '<span class="flag">prevent</span>' : ""}${e.stop ? '<span class="flag">stop</span>' : ""}`;
  }
  const label = it.label ? `<b>${esc(it.label)}</b>` : "";
  if (it.value === null)
    return `${label}${it.group === "branches" ? '<span class="nul">test: null</span>' : '<span class="nul">true</span>'}`;
  return `${label}${it.label && it.group !== "branches" ? '<span class="to">=</span>' : ""}${it.value.map(partHtml).join("")}`;
}

/** Keys an item flies from: its tokens, else its chunks, else the source. */
function itemFrom(u: Unit, it: Item): string[] {
  const keys: string[] = [];
  for (const id of it.chunks) {
    const ch = u.chunks[id];
    ch.exprs.forEach((e, ei) => {
      if (e.toks.length) keys.push(K.token(u.index, id, ei, 0));
    });
  }
  for (const id of it.chunks) keys.push(K.chunk(u.index, id));
  for (const id of it.chunks) keys.push(K.src(u.index, id));
  return keys;
}

export function itemHtml(n: Now, u: Unit, node: NodeInfo, it: Item): string {
  const key = K.item(u.index, node.nid, it.path);
  if (!n.has(key)) return "";
  // tokens that appear in the same step go first
  const wave = it.exprs.length && n.step.id.startsWith("line:") ? 1 : 0;
  return `<span class="it it-${it.kind}${n.on(key)}" data-flip${of(u.index, node.nid, it.path)} ${at(key, itemFrom(u, it), wave)}>${itemValue(it)}</span>`;
}

const GROUPS: Record<string, string[]> = {
  element: ["tag", "classes", "attrs", "toggles", "events"],
  text: ["parts"],
  if: ["match", "branches"],
  for: ["item", "index", "of", "key"],
  embed: ["component", "dynamic", "name", "key", "props"],
  outlet: [],
};

export function readsHtml(n: Now, u: Unit, node: NodeInfo): string {
  if (!n.has(`${K.node(u.index, node.nid)}:reads`)) return "";
  if (!node.reads.length)
    return `<span class="rd rd-none" title="nothing can change here">static</span>`;
  return node.reads
    .map((dep) => {
      const key = K.read(u.index, node.nid, dep);
      const src = readSources(u, node, dep);
      const from = [
        ...src.children.map((ch) => K.read(u.index, ch, dep)),
        ...src.items.map((p) => K.item(u.index, node.nid, p)),
      ];
      return `<span class="rd${n.on(key)}" data-flip data-dep="${esc(dep)}"${of(u.index, node.nid, "reads")} ${at(key, from)}>${esc(dep)}</span>`;
    })
    .join("");
}

/** The state a node is in while `diff` runs. */
export const runClass = (n: Now, u: Unit, nid: number): string => {
  const as = n.scene?.nodes[`${u.index}:${nid}`];
  return as && !n.scene?.applied
    ? ` run-${as}`
    : as === "patch"
      ? " run-patch"
      : "";
};

export function cardHtml(
  n: Now,
  u: Unit,
  node: NodeInfo,
  o: { empty?: boolean; reads?: boolean; extra?: string } = {},
): string {
  const key = K.node(u.index, node.nid);
  if (!n.has(key)) return "";
  const here =
    n.step.unit === u.index && n.step.nid === node.nid ? " is-here" : "";
  const rows = GROUPS[node.node.type]
    .map((g) => {
      const its = node.items.filter((it) => it.group === g);
      if (g === "match" && !its.length) return "";
      const html = its.map((it) => itemHtml(n, u, node, it)).join("");
      if (!its.length && !o.empty) return "";
      if (!html && !o.empty) return "";
      const many = [
        "classes",
        "attrs",
        "toggles",
        "events",
        "parts",
        "branches",
        "props",
      ].includes(g);
      return `<div class="row${html ? "" : " is-empty"}"><dt>${g}</dt><dd>${html || (many ? "[ ]" : its.length ? "…" : "null")}</dd></div>`;
    })
    .join("");
  const reads = o.reads === false ? "" : readsHtml(n, u, node);
  return `<article class="card ty-${node.node.type}${n.on(key)}${here}${runClass(n, u, node.nid)}" data-flip${of(u.index, node.nid)} ${at(key)}><header><b>${node.node.type}</b>${["element", "embed"].includes(node.node.type) ? `<span class="nm">${esc(nameOf(node.node))}</span>` : ""}<span class="nid">#${node.nid}</span></header><dl>${rows}</dl>${reads ? `<footer><em>reads</em>${reads}</footer>` : ""}${o.extra ?? ""}</article>`;
}

/* -------------------------------------------------------------------- code */

const KEYWORD =
  /^(?:const|let|function|return|if|else|for|null|undefined|true|false)$/;

/** Colours of a piece of generated JS. */
export function js(text: string): string {
  if (/^\s*(?:\/\/|\/\*\*)/.test(text))
    return `<span class="j-c">${esc(text)}</span>`;
  return text.replace(
    /("(?:[^"\\]|\\.)*")|([A-Za-z_$][\w$]*)|([^"A-Za-z_$]+)/g,
    (all, str?: string, word?: string) => {
      if (str) return `<span class="j-s">${esc(str)}</span>`;
      if (word && KEYWORD.test(word)) return `<span class="j-k">${word}</span>`;
      if (word && /^(?:prev|next)/.test(word))
        return `<span class="j-${word.startsWith("prev") ? "prev" : "next"}">${word}</span>`;
      if (
        word &&
        /^(?:toText|toAttr|joinClasses|setAttr|sameValues|asView|checkListKey|changedRows|diffKeyedList|childEnv|resolveOutlet)$/.test(
          word,
        )
      )
        return `<span class="j-h">${word}</span>`;
      return esc(all);
    },
  );
}

export interface Mark {
  from: number;
  to: number;
  field: string;
  kind: "expr" | "reads" | "static" | "nid";
}

/** The pieces of a (trimmed) code line that were made from the template. */
export function marksOf(u: Unit, l: CodeLine): Mark[] {
  const text = l.text.trimStart();
  const node = l.nid === null ? undefined : u.nodes.get(l.nid);
  if (!node || text.startsWith("//")) return [];
  const marks: Mark[] = [];
  const put = (piece: string, field: string, kind: Mark["kind"]): void => {
    let i = piece ? text.indexOf(piece) : -1;
    while (i >= 0) {
      const to = i + piece.length;
      if (!marks.some((m) => i < m.to && to > m.from))
        marks.push({ from: i, to, field, kind });
      i = text.indexOf(piece, to);
    }
  };
  for (const s of [...l.subs].sort((a, b) => b.text.length - a.text.length))
    if (/[A-Za-z]/.test(s.text))
      put(s.text, s.field, s.field === "reads" ? "reads" : "expr");
  // `idSuffix + "1"`: the number of the node
  for (const m of text.matchAll(/[sS]uffix \+ ("\/?\d+[se[\]]?")/g)) {
    const from = m.index + m[0].length - m[1].length;
    marks.push({ from, to: from + m[1].length, field: "nid", kind: "nid" });
  }
  const fixed: [string, string][] = [];
  for (const it of node.items) {
    if (it.group === "parts" && typeof it.raw === "string")
      fixed.push([show(it.raw), it.path]);
    if (it.group === "classes")
      fixed.push([
        show(
          node.items
            .filter((x) => x.group === "classes")
            .map((x) => x.raw)
            .join(" "),
        ),
        it.path,
      ]);
    if (it.group === "tag" && text.startsWith("tag:"))
      fixed.push([show(it.raw), it.path]);
    if (["attrs", "toggles", "props"].includes(it.group) && it.label)
      fixed.push([show(it.label), it.path]);
    if (it.group === "attrs")
      for (const p of it.value ?? [])
        if (typeof p === "string") fixed.push([show(p), it.path]);
    if (it.kind === "event")
      fixed.push(
        [show(it.label), it.path],
        [show((it.raw as { msg: string }).msg), it.path],
      );
    if (it.path === "name") fixed.push([show(`${it.raw}.`), it.path]);
  }
  for (const [piece, path] of fixed)
    if (piece.length > 2) put(piece, path, "static");
  return marks.sort((a, b) => a.from - b.from);
}

/** A code line with the pieces that were made from the data marked. */
export function codeText(n: Now, u: Unit, l: CodeLine): string {
  const text = l.text.trimStart();
  const marks = marksOf(u, l);
  let out = "";
  let pos = 0;
  marks.forEach((m, j) => {
    out += js(text.slice(pos, m.from));
    const node = u.nodes.get(l.nid!)!;
    const from =
      m.field === "reads"
        ? node.reads.map((r) => K.read(u.index, node.nid, r))
        : m.kind === "nid"
          ? []
          : [K.item(u.index, node.nid, m.field)];
    out += `<span class="hl hl-${m.kind}"${of(u.index, l.nid, m.field)} ${at(`h:${u.index}:${l.i}:${j}`, from)}>${js(text.slice(m.from, m.to))}</span>`;
    pos = m.to;
  });
  return out + js(text.slice(pos));
}

export interface CodeOpts {
  fn?: "diff" | "render";
  only?: (l: CodeLine) => boolean;
  values?: boolean;
  /** Take the common indentation away. */
  trim?: boolean;
}

export function codeHtml(n: Now, u: Unit, o: CodeOpts = {}): string {
  const fn = o.fn ?? "diff";
  const scene = n.scene;
  const ls = u.code.filter(
    (l) =>
      l.fn === fn &&
      l.text &&
      !l.text.startsWith("/**") &&
      (!o.only || o.only(l)) &&
      n.has(K.code(u.index, l.i)),
  );
  const cut = o.trim
    ? Math.min(...ls.map((l) => l.text.length - l.text.trimStart().length))
    : 0;
  return `<div class="code">${ls
    .map((l) => {
      const key = K.code(u.index, l.i);
      const ref = `${u.index}:${l.i}`;
      const test = scene?.tests[ref];
      const value = scene?.values[ref];
      const live = scene?.at.includes(ref) ?? false;
      const skip =
        scene && !scene.applied && l.owner !== null
          ? scene.nodes[`${u.index}:${l.owner}`] === "skip" &&
            l.group !== "guard"
          : false;
      const mark = test === undefined ? "" : test ? "✓" : "✗";
      const val =
        o.values !== false && value && live
          ? `<span class="val">${esc(short(value.value))}</span>`
          : "";
      const indent = l.text.length - l.text.trimStart().length - cut;
      const html = codeText(n, u, l);
      return `<div class="cl${n.on(key)}${live ? " is-on is-live" : ""}${skip ? " is-skip" : ""}${test === undefined ? "" : test ? " is-yes" : " is-no"}" data-flip${of(u.index, l.nid, l.field ?? "")} data-k="${key}" style="--in:${indent}"><span class="gt">${mark}</span><span class="tx">${html}${val}</span></div>`;
    })
    .join("")}</div>`;
}

export function short(v: unknown, max = 46): string {
  const s = show(v);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/* --------------------------------------------------------------------- run */

/** The state before and after, field by field. */
export function stateHtml(n: Now): string {
  const s = n.scene;
  const state = s?.prev ?? n.t.lesson.state;
  const names = [
    ...new Set([...Object.keys(state), ...Object.keys(s?.next ?? {})]),
  ];
  const value = (v: unknown): string => {
    if (Array.isArray(v))
      return `<span class="arr">[${v.map((x) => `<span class="one">${esc(compact(x))}</span>`).join("")}]</span>`;
    return esc(compact(v));
  };
  return `<div class="state">${names
    .map((k) => {
      const changed = s?.changed.includes(k) ?? false;
      return `<div class="sv${changed ? " is-changed" : ""}" data-dep="${esc(k)}" data-flip data-k="v:${esc(k)}"><b>${esc(k)}</b>${
        s
          ? changed
            ? `<span class="old"><i>was</i>${value(s.prev[k])}</span><span class="new"><i>now</i>${value(s.next[k])}</span>`
            : `<span class="same">${value(s.next[k])}</span>`
          : `<span class="same">${value(state[k])}</span>`
      }</div>`;
    })
    .join("")}</div>`;
}

/** `{ id: 1, name: "Ann" }`, without the quotes of JSON keys. */
export const compact = (v: unknown): string =>
  show(v)
    .replace(/"([A-Za-z_$][\w$]*)":/g, "$1: ")
    .replace(/,(?=[A-Za-z_$][\w$]*: )/g, ", ");

export function patchesHtml(n: Now): string {
  const s = n.scene;
  if (!s) return "";
  if (!s.patches.length)
    return `<div class="none">${s.applied || n.step.id.endsWith(":all") ? "[ ] no patches" : "no patches yet"}</div>`;
  return `<div class="pts">${s.patches
    .map((f, j) => {
      const fresh = j >= s.patches.length - s.fresh;
      return `<div class="pt-c op-${f.patch.op}${fresh ? " is-on is-new" : ""}" data-flip${of(f.unit, f.nid)} ${at(K.patch(s.change, j), [K.code(f.unit, f.i)])}><b>${f.patch.op}</b><span>${esc(patchText(f.patch).slice(f.patch.op.length + 1))}</span></div>`;
    })
    .join("")}</div>`;
}

/** The DOM as lines, with the ids and markers `diff` talks about. */
export function domHtml(n: Now): string {
  const s = n.scene;
  if (!s) return "";
  const out: string[] = [];
  const hit = new Set(s.applied ? s.touched : []);
  const walk = (nodes: VNode[], depth: number, scope: string): void => {
    let base = scope;
    let k = 0;
    for (const v of nodes) {
      if (v.t === "marker") {
        // keys follow the markers, so a moved item keeps its own lines
        if (/\[$|s$/.test(v.id)) {
          base = v.id;
          k = 0;
        } else if (/\]$|e$/.test(v.id)) base = `${v.id}/`;
        out.push(
          `<div class="dl mk${hit.has(v.id) ? " is-hit" : ""}" data-flip data-k="d:${esc(v.id)}" style="--in:${depth}">&lt;!--${esc(v.id)}--&gt;</div>`,
        );
        continue;
      }
      const key = `${base}.${k++}`;
      const id = v.id ? `<span class="did">${esc(v.id)}</span>` : "";
      const on = v.id && hit.has(v.id) ? " is-hit" : "";
      if (v.t === "text") {
        out.push(
          `<div class="dl${on}" data-flip data-k="d:${esc(key)}" style="--in:${depth}">${id}<span class="str">${esc(show(v.text))}</span></div>`,
        );
        continue;
      }
      const attrs = Object.entries(v.attrs)
        .map(
          ([a, x]) =>
            ` <span class="r-attr">${esc(a)}</span>=<span class="str">${esc(show(x))}</span>`,
        )
        .join("");
      const events = Object.entries(v.events)
        .map(
          ([e, m]) =>
            ` <span class="r-event">@${esc(e)}→${esc(m.id)}${m.payload === undefined ? "" : esc(`(${compact(m.payload)})`)}</span>`,
        )
        .join("");
      const only =
        v.children.length === 1 && v.children[0].t === "text"
          ? v.children[0]
          : null;
      const inner = only
        ? `<span class="${only.id && hit.has(only.id) ? "is-hit-in" : ""}">${only.id ? `<span class="did">${esc(only.id)}</span>` : ""}${esc(only.text)}</span>&lt;/<span class="r-tag">${v.tag}</span>&gt;`
        : "";
      out.push(
        `<div class="dl${on || (only?.id && hit.has(only.id) ? " is-hit" : "")}" data-flip data-k="d:${esc(key)}" style="--in:${depth}">${id}&lt;<span class="r-tag">${v.tag}</span>${attrs}${events}&gt;${inner}</div>`,
      );
      if (!only) walk(v.children, depth + 1, key);
    }
  };
  walk(s.dom, 0, "root");
  return `<div class="dom${s.applied ? " is-applied" : ""}">${out.join("")}</div>`;
}

/** The keyed list algorithm: keys before, in the DOM now, and wanted. */
export function listHtml(n: Now): string {
  const l = n.scene?.list;
  if (!l || n.scene?.applied) return "";
  const row = (title: string, keys: string[], kind: string): string =>
    `<div class="kr"><em>${title}</em>${keys
      .map((k) => {
        const is = l.op?.key === k;
        const gone = kind === "old" && !l.next.includes(k);
        const anew = kind !== "old" && !l.prev.includes(k);
        const before = kind === "dom" && l.op?.before === k;
        return `<span class="ky${is ? " is-on" : ""}${gone ? " is-gone" : ""}${anew ? " is-add" : ""}${before ? " is-before" : ""}${l.done.includes(k) && kind === "dom" ? " is-ok" : ""}" data-flip data-k="y:${kind}:${esc(k)}">${esc(k)}</span>`;
      })
      .join("")}</div>`;
  return `<div class="keys">${row("before", l.prev, "old")}${row("in the DOM", l.order, "dom")}${row("wanted", l.next, "want")}</div>`;
}

/** The lines of every unit that has a name worth showing. */
export function eachUnit(
  n: Now,
  draw: (u: Unit) => string,
  always = false,
): string {
  const units = [...n.t.units].reverse();
  const many = units.length > 1;
  return units
    .map((u) => {
      const body = draw(u);
      if (!body && !always) return "";
      return many
        ? `<section class="file"><h4>${esc(u.name)}</h4>${body}</section>`
        : body;
    })
    .join("");
}

export { pathOfChunk };
