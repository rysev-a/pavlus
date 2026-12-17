/**
 * The picture of the decks about ids: the things inside `<p>` on the page, and
 * under them the notebook of the DOM plugin, which knows some of them by id.
 * The things are read from what `render` returned, or from the real page.
 */
import type {
  View,
  VNode,
} from "../../../../framework/client/src/runtime/vnode.ts";
import { arrow, box, esc, keep, word } from "./deck.ts";
import type { Note, PlaceView } from "./position.ts";

export type State = Record<string, unknown>;

/** One node inside `<p>`. */
export interface Thing {
  kind: "el" | "text" | "flag";
  text: string;
  tag?: string;
  /** The id the notebook knows it by. */
  id?: string;
  /** What it is called in the picture, when there is no id. */
  key?: string;
  /** Put there by somebody else. */
  stranger?: boolean;
}

const wordsOf = (n: VNode): string =>
  n.t === "text"
    ? n.text
    : n.t === "el"
      ? n.children.map(wordsOf).join("")
      : "";

/** The things the view puts into its only element. */
export function thingsOf(view: View, state: State): Thing[] {
  const [p] = view.render(state);
  if (p.t !== "el") throw new Error("the template must have one element");
  return p.children.map((n) => ({
    kind: n.t === "marker" ? "flag" : n.t,
    text: wordsOf(n),
    ...(n.t === "el" && { tag: n.tag }),
    ...(n.id !== undefined && { id: n.id }),
  }));
}

const FLAG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 22V3M6 4h12l-3.4 4L18 12H6"/></svg>';

export interface MemoryOptions {
  /** Without it only the page is there. */
  book?: boolean;
  /** Ids to look at. */
  on?: string[];
  /** Ids that are new: they come last. */
  fresh?: string[];
  /** Under the things stand their ids, or their places in `<p>`. */
  by?: "id" | "place";
  /** In front of all keys, when there are two pictures in a scene. */
  name?: string;
}

export function memory(things: Thing[], o: MemoryOptions = {}): string {
  const { book = true, on = [], fresh = [], by = "id", name = "" } = o;
  const at = (i: number, row: number): string =>
    `style="grid-area:${row}/${i + 1}"`;
  let out = box(
    `${name}paper`,
    "paper",
    word(`${name}paper:p`, "&lt;p&gt;", "label"),
  );
  things.forEach((t, i) => {
    const called = t.key ?? t.id ?? t.tag ?? String(i);
    const key = `${name}th:${called}`;
    const d = fresh.includes(called) ? 450 : 0;
    // what is written under the thing
    const under = by === "place" ? String(i) : t.id;
    const cls = under !== undefined && on.includes(under) ? " is-lit" : "";
    const text = t.text === "" ? "&nbsp;" : keep(t.text);
    const kind = t.stranger
      ? "block"
      : t.tag
        ? "tag"
        : t.id || t.key
          ? "hole"
          : "text";
    const inner =
      t.kind === "flag"
        ? box(key, `flag${cls}`, word(`${key}:flag`, FLAG, "", d), d)
        : `${t.tag ? word(`${key}:tag`, esc(`<${t.tag}>`), `tag-label${t.stranger ? " c-block" : ""}`) : ""}${box(key, `piece c-${kind}${cls}`, word(`${key}:${t.text}`, text, "ink", d), d)}`;
    out += `<div class="thing" ${at(i, 2)}>${inner}</div>`;
    if (book && under !== undefined)
      out += `<div class="to" ${at(i, 3)}>${arrow(`${name}to:${under}`, "up", 350 + d)}</div><div class="key" ${at(i, 5)}>${word(`${name}key:${under}`, by === "place" ? under : `"${under}"`, `c-${by} mark${cls}`, 250 + d)}</div>`;
  });
  if (book)
    out += box(
      `${name}book`,
      `book${by === "place" ? " is-ruler" : ""}`,
      word(
        `${name}book:name`,
        by === "place"
          ? "places in <code>&lt;p&gt;</code>"
          : "notebook <code>nodes</code>",
        "label",
        100,
      ),
    );
  return `<div class="memory" style="--n:${things.length}">${out}</div>`;
}

/* ------------------------------------------------------------- the live page */

/** What a live slide shows; `frontend/memory.ts` reads it from the page. */
export interface Snapshot {
  state: State;
  /** Without a mounted page there is nothing in it. */
  mounted: boolean;
  things: Thing[];
  html: string;
  patches: string;
  /** Ids that came with the last order. */
  fresh: string[];
  /** Somebody else has put a thing into the page. */
  stranger?: boolean;
}

/** A live slide: its page, the first data, and how it is drawn. */
export interface Exhibit {
  first: State;
  /** What stands behind it: `frontend/memory.ts` opens it. */
  page:
    | { kind: "id"; view: View }
    | { kind: "place"; view: PlaceView }
    | { kind: "duel"; id: View; place: PlaceView };
  /** For a duel there are two snapshots: by id, by place. */
  draw(s: Snapshot, other?: Snapshot): string;
}

/** The things inside the only element of these notes. */
export function thingsIn(notes: Note[], keys: (n: Note, i: number) => string) {
  const [p] = notes;
  if (p.t !== "el") throw new Error("the template must have one element");
  const text = (n: Note): string =>
    n.t === "text" ? n.text : n.children.map(text).join("");
  return p.children.map(
    (n, i): Thing => ({
      kind: n.t,
      text: text(n),
      ...(n.t === "el" ? { tag: n.tag } : { key: keys(n, i) }),
    }),
  );
}

/** The first snapshot, before there is a page. */
export const opening = (view: View, state: State, html: string): Snapshot => ({
  state,
  mounted: true,
  things: thingsOf(view, state),
  html,
  patches: "[]",
  fresh: [],
});

/** Buttons that set a field; the current value is pressed. */
export const choice = (
  s: Snapshot,
  field: string,
  options: [label: string, value: unknown][],
): string =>
  `<div class="choice" role="group" aria-label="${field}">${word(`choice:${field}`, field, "label")}${options
    .map(
      ([label, value]) =>
        `<button type="button" class="t" data-t="set:${field}:${label}" data-set="${esc(JSON.stringify({ [field]: value })).replace(/"/g, "&quot;")}" aria-pressed="${s.state[field] === value}">${label}</button>`,
    )
    .join("")}</div>`;

export const htmlLine = (s: Snapshot): string =>
  `<div class="as-html">${word("html:label", "the HTML", "label")}${word(`html:${esc(s.html).replace(/"/g, "")}`, esc(s.html), "src")}</div>`;
