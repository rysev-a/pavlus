/**
 * What a presentation is made of, and the pieces its scenes are written with.
 *
 * A beat is its words and a scene, a string of HTML. Between two scenes the
 * symbols fly by themselves (`frontend/morph.ts`): `data-g` is the number of a
 * symbol in the template, `data-at` the place it has now.
 */
import type { Listing } from "./hello.ts";

export interface Beat {
  chapter: number;
  /** A few words, read first. */
  title: string;
  /** The sentence with the details. */
  text: string;
  scene: string;
  /** After a step forward the next beat follows by itself, in milliseconds. */
  then?: number;
}

export interface Deck {
  /** In front of the chapter in the address; empty for the first deck. */
  id: string;
  title: string;
  chapters: string[];
  beats: Beat[];
}

/** Collects the beats of a deck; `chapter` starts the next chapter. */
export function deckOf(
  id: string,
  title: string,
): {
  deck: Deck;
  chapter(name: string): void;
  beat(title: string, text: string, scene: string, then?: number): void;
} {
  const deck: Deck = { id, title, chapters: [], beats: [] };
  return {
    deck,
    chapter: (name) => {
      deck.chapters.push(name);
    },
    beat: (title, text, scene, then) => {
      const chapter = deck.chapters.length - 1;
      deck.beats.push({ chapter, title, text, scene, then });
    },
  };
}

export type Span = readonly [from: number, to: number];

export const inside = (i: number, [from, to]: Span): boolean =>
  i >= from && i < to;

export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Text that keeps its gaps. */
export const keep = (s: string): string => esc(s).replace(/ /g, "&nbsp;");

/** Markup as a part of a key: only its words. */
export const plain = (html: string): string =>
  html.replace(/<[^>]+>|"|&\w+;/g, "");

/** Any text that is no symbol; the same `key` in the next scene stays. */
export const word = (key: string, html: string, cls = "", d = 0): string =>
  `<span class="t ${cls}" data-t="${key}"${d ? ` data-d="${d}"` : ""}>${html}</span>`;

export const box = (key: string, cls: string, html: string, d = 0): string =>
  `<div class="k ${cls}" data-k="${key}"${d ? ` data-d="${d}"` : ""}>${html}</div>`;

/** A piece of code between the symbols. */
export const code = (key: string, text: string, d = 0): string =>
  word(key, keep(text), "soft", d);

export const arrow = (key: string, cls = "", d = 0): string =>
  word(
    key,
    '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M2 12h42M34 3l10 9-10 9"/></svg>',
    `arrow ${cls}`,
    d,
  );

/** A piece of the page, as the browser shows it. */
export const card = (key: string, html: string, d = 0): string =>
  box(key, "page", html, d);

export const yes = '<b class="yes">yes</b>';
export const no = '<b class="no">no</b>';
export const value = (s: string): string => `<b class="v">"${keep(s)}"</b>`;

export const stack = (...html: string[]): string =>
  `<div class="stack">${html.join("")}</div>`;

/** A value as one writes it in code: `{ op: "text", id: "3" }`. */
export function literal(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  const fields = Object.entries(v).map(([k, x]) => `${k}: ${literal(x)}`);
  return `{ ${fields.join(", ")} }`;
}

/** The link of the last slides. */
export const more = (d: number): string =>
  `<p class="more">${word("more", 'Attributes, events, lists and components: <a id="details" href="details/index.html">the five detailed diagrams</a>', "", d)}</p>`;

/** Lines of the compiler; `on` are the ones that run, with what they found. */
export function listing(
  l: Listing,
  on: Record<number, string> = {},
  opts: { from?: number; to?: number; cls?: string } = {},
): string {
  const { from = 0, to = l.lines.length } = opts;
  const file = l.file.split("/").slice(l.file.endsWith("/mod.ts") ? -2 : -1);
  const name = `${file.join("/")}:${plain(l.lines[from]).slice(0, 16)}`;
  const order = Object.keys(on).map(Number);
  const rows = l.lines.slice(from, to).map((line, k) => {
    const n = from + k;
    const d = order.indexOf(n) * 300;
    const found = on[n]
      ? word(`${name}:${n}:${plain(on[n])}`, on[n], "found", d + 60)
      : "";
    return `<div class="ln${n in on ? " is-on" : ""}" style="--d:${Math.max(0, d)}">${word(`${name}:${n}`, keep(line), "src")}${found}</div>`;
  });
  return `<figure class="listing ${opts.cls ?? ""}"><figcaption>${word(`${name}:file`, file.join("/"))}</figcaption><div class="lines">${rows.join("")}</div></figure>`;
}

/** The symbols of one template, which play in every scene of its deck. */
export interface Cast {
  /** One symbol in the place `at`. */
  symbol(i: number, at: string, cls?: string, d?: number): string;
  symbols(span: Span, at: string, cls?: string, d?: number): string;
  /**
   * Lines of a program; `«name»` in them stands for the symbols of a run, and
   * what is between `‹ ›` is an id, between `⟨ ⟩` a place.
   */
  program(
    key: string,
    lines: string[],
    runs: Record<string, Span>,
    on?: Record<number, string>,
  ): string;
}

export function castOf(source: string, kind: (i: number) => string): Cast {
  const symbol: Cast["symbol"] = (i, at, cls = kind(i), d = 0) =>
    `<i class="g ${cls}${source[i] === " " ? " gap" : ""}" data-g="${i}" data-at="${at}"${d ? ` data-d="${d}"` : ""}>${keep(source[i])}</i>`;
  const symbols: Cast["symbols"] = ([from, to], at, cls, d = 0) => {
    let out = "";
    for (let i = from; i < to; i++) out += symbol(i, at, cls ?? kind(i), d);
    return `<span class="run">${out}</span>`;
  };
  const program: Cast["program"] = (key, lines, runs, on = {}) => {
    const order = Object.keys(on).map(Number);
    let copy = 0;
    return `<div class="write" data-program="${key}">${lines
      .map((line, n) => {
        const html = line
          .split(/(«\w+»|‹[^›]+›|⟨[^⟩]+⟩)/)
          .map((part, k) => {
            const hit = /^«(\w+)»$/.exec(part);
            if (hit)
              return symbols(
                runs[hit[1]],
                copy++ === 0 ? "code" : `${key}:${copy}`,
              );
            const id = /^‹(.+)›$/.exec(part);
            if (id)
              return word(`${key}:${n}:${k}`, esc(id[1]), "c-id mark", n * 40);
            const place = /^⟨(.+)⟩$/.exec(part);
            if (place)
              return word(
                `${key}:${n}:${k}`,
                keep(place[1]),
                "c-place mark",
                n * 40,
              );
            return part ? code(`${key}:${n}:${k}`, part, n * 40) : "";
          })
          .join("");
        const d = Math.max(0, order.indexOf(n)) * 300;
        const found = on[n]
          ? word(`${key}:${n}:${plain(on[n])}`, on[n], "found", d + 400)
          : "";
        return `<div class="ln${n in on ? " is-on" : ""}" style="--d:${d + 350}">${html}${found}</div>`;
      })
      .join("")}</div>`;
  };
  return { symbol, symbols, program };
}

/* ---------------------------------------------------------------- the boxes */

/** A node of a template: a text, or a tag (or `if`) with its children. */
export interface Box {
  id: number;
  /** Class of the colour: `tag`, `text`, `hole`, `block`. */
  kind: string;
  /** The text, or what stands at the top of the tag. */
  html: string;
  kids?: Box[];
}

export interface TreeOptions {
  /** The numbers; `count` lets them come one after another. */
  numbers?: "count" | "there";
  /** A few words at each box. */
  says?: Partial<Record<number, string>>;
  /** When the words come, in order; the others are there at once. */
  later?: number[];
  /** Boxes nobody has to look at any more. */
  off?: number[];
  on?: number[];
  /** The words are written to from outside: `count-<id>`. */
  counted?: boolean;
}

/** Boxes inside boxes. */
export function tree(root: Box, o: TreeOptions = {}): string {
  const number = (id: number): string => {
    if (!o.numbers) return "";
    const d = o.numbers === "count" ? 300 + id * 450 : 0;
    return word(`no:${id}`, String(id), "num", d);
  };
  const says = (id: number): string => {
    const text = o.says?.[id];
    if (text === undefined) return "";
    const at = o.later?.indexOf(id) ?? -1;
    return `<span class="t says" data-t="says:${id}:${o.counted ? "live" : plain(text)}"${at >= 0 ? ` data-d="${300 + at * 500}"` : ""}${o.counted ? ` id="count-${id}"` : ""}>${text}</span>`;
  };
  const draw = (b: Box): string => {
    const cls = `${o.off?.includes(b.id) ? " is-off" : ""}${o.on?.includes(b.id) ? " is-lit" : ""}`;
    if (!b.kids)
      return `<div class="leaf${cls}">${box(`b:${b.id}`, `piece c-${b.kind}`, `${number(b.id)}${b.html}`)}${says(b.id)}</div>`;
    const inner = b.kids.map(draw).join("");
    return box(
      `b:${b.id}`,
      `el c-${b.kind}${cls}`,
      `<header>${number(b.id)}<div><b class="tag">${b.html}</b>${says(b.id)}</div></header>${b === root ? `<div class="kids">${inner}</div>` : inner}`,
    );
  };
  return `<div class="board">${draw(root)}</div>`;
}
