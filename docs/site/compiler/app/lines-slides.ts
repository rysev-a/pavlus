/**
 * The second deck: a span, a text and a link in one paragraph. Which boxes
 * the lines make, which of them read the data, how one patch finds the one
 * text that changes, and what changes when the blank stands somewhere else.
 */
import {
  arrow,
  type Box,
  box,
  card,
  castOf,
  code,
  deckOf,
  inside,
  keep,
  listing,
  literal,
  more,
  type Span,
  stack,
  type TreeOptions,
  tree,
  word,
  yes,
} from "./deck.ts";
import {
  A,
  ACTORS,
  APPLY,
  BAR,
  FIRST,
  GAPS,
  HOLE,
  HREF,
  LAST,
  MARK,
  MIDDLE,
  MIDDLE_DIFF,
  NAME,
  NEST,
  NOTE,
  NUMBER,
  P,
  type Place,
  PLAIN_DIFF,
  READS,
  SKIP,
  SPAN,
  stateOf,
  VARIANTS,
} from "./lines.ts";

const kind = (i: number): string => {
  if ([P, SPAN, A].some((s) => inside(i, s))) return "c-tag";
  if (inside(i, HREF)) return "c-attr";
  return inside(i, HOLE) ? "c-hole" : "c-text";
};
const { symbols, program } = castOf(ACTORS, kind);
const RUNS = { name: NAME, words: MIDDLE.words };

const order = (place: Place, next: string): string =>
  literal(VARIANTS[place].change("Ann", next)[0]);

/* ---------------------------------------------------------------- the lines */

/** The template in its four lines; with `hole` the middle text has a blank. */
const lines = (o: { hole?: boolean; steps?: boolean } = {}): string => {
  const step = (line: number): string =>
    word(`step:${line}`, "&nbsp;&nbsp;", `step${o.steps ? " is-seen" : ""}`);
  const says = (line: number, text: string): string =>
    o.steps ? word(`in:${line}`, text, "says", 300 + line * 350) : "";
  const text = (t: { words: Span; last: Span }, hole = false): string =>
    `${symbols(t.words, "line")}${hole ? symbols(HOLE, "line", undefined, 350) : symbols(t.last, "line")}`;
  const rows = [
    `${symbols(P, "line")}${says(0, "the outside")}`,
    `${step(1)}${symbols(SPAN, "line")}${code("l:1", " ")}${text(FIRST)}${says(1, "inside p")}`,
    `${step(2)}${word("bar", "|", "ink")}${code("l:2", " ")}${text(MIDDLE, o.hole)}${says(2, "inside p")}`,
    `${step(3)}${symbols(A, "line")}${code("l:3a", "(")}${symbols(HREF, "line")}${code("l:3b", ") ")}${text(LAST)}${says(3, "inside p")}`,
  ];
  return `<div class="tpl" data-lead>${rows.map((r) => `<div>${r}</div>`).join("")}</div>`;
};

/* ---------------------------------------------------------------- the boxes */

interface Board extends TreeOptions {
  /** Where the blank stands. */
  hole?: Place;
  /** What stands in the blank; without it the blank is still open. */
  name?: string;
  /** The name is new. */
  fresh?: boolean;
  /** Tags as the browser names them. */
  page?: boolean;
}

function board(o: Board): string {
  const { hole = "middle" } = o;
  /** The value of the blank, or the blank itself. */
  const blank = (text: string): string =>
    `<span class="t c-hole${o.fresh ? " is-fresh" : ""}" data-t="value:${text}" data-d="${o.fresh ? 500 : 250}"${o.counted ? ' id="live-word"' : ""}>${text}</span>`;
  const leaf = (
    id: number,
    t: { words: Span; last: Span },
    place: Place,
  ): Box => {
    const open = hole === place && o.name === undefined;
    const last =
      hole !== place
        ? symbols(t.last, "board")
        : open
          ? symbols(HOLE, "board")
          : blank(o.name!);
    const kind = hole === place ? "hole" : "text";
    return { id, kind, html: `${symbols(t.words, "board")}${last}` };
  };
  const tag = (id: number, span: Span, kids: Box[], attr = ""): Box => ({
    id,
    kind: "tag",
    html: `${o.page ? word(`lt:${id}`, "&lt;", "c-tag") : ""}${symbols(span, "board")}${attr}${o.page ? word(`gt:${id}`, "&gt;", "c-tag") : ""}`,
    kids,
  });
  const href =
    hole !== "href"
      ? symbols(HREF, "board")
      : `${word("href:1", 'href="', "c-attr")}${blank(stateOf(o.name ?? "Ann").url)}${word("href:2", '"', "c-attr")}`;
  return tree(
    tag(0, P, [
      tag(1, SPAN, [leaf(2, FIRST, "first")]),
      leaf(3, MIDDLE, "middle"),
      tag(
        4,
        A,
        [leaf(5, LAST, "last")],
        `${word("attr:gap", "&nbsp;")}${href}`,
      ),
    ]),
    o,
  );
}

/* ----------------------------------------------------------------- the page */

/** The paragraph on the page, with its span and its link. */
const sentence = (at: string, name: string, cls = "", d = 0): string =>
  `<span class="para" style="--d:${d}"><u>${symbols([FIRST.words[0], FIRST.last[1]], at, "ink", d)}</u><span>${symbols(MIDDLE.words, at, "ink", d)}${word(`${at}:name`, name, `c-hole ${cls}`, d + 500)}</span><s>${symbols([LAST.words[0], LAST.last[1]], at, "c-tag", d)}</s></span>`;

const state = (key: string, label: string, name: string): string =>
  `<div>${word(`${key}:label`, label, "label")}${box(key, "value c-hole", `${code(`${key}:1`, '{ name: "')}${word(`${key}:v`, name, "c-hole")}${code(`${key}:2`, '" }')}`)}</div>`;

const states = (): string =>
  `<div class="states">${state("prev", "prev, the old data", "Ann")}${arrow("a:states")}${state("next", "next, the new data", "Bob")}</div>`;

const notebook = (lit = false): string =>
  `<div class="notebook">${box("book", `book${lit ? " is-lit" : ""}`, `${word("book:name", "notebook <code>nodes</code>", "label", 200)}<div>${word("book:key", '"3"', "ink", 350)}${arrow("point", "", 500)}${word("book:to", "the text of box 3", "says", 450)}</div>`, 100)}</div>`;

/** A real page, and how often the browser saw a change in each box. */
const live = (hole: Place): string => {
  const never = "changed 0 times";
  return `<div class="live is-boxes">
    <div class="names" role="group" aria-label="New name">${["Ann", "Bob", "Mia"].map((n, i) => `<button type="button" class="t" data-t="name:btn:${n}" data-d="${i * 80}" data-name="${n}" aria-pressed="${n === "Ann"}">${n}</button>`).join("")}</div>
    ${card("page", `<div class="t ink" data-t="mount" id="live-mount" data-place="${hole}"></div>`)}
    ${board({ hole, name: "Ann", numbers: "there", page: true, counted: true, on: [VARIANTS[hole].box], says: { 0: never, 1: never, 2: never, 3: never, 4: never, 5: never } })}
    ${box("patch", "patch", '<span class="t" data-t="patch:live" id="live-patch">patches: []</span>')}
  </div>`;
};

/* -------------------------------------------------------------------- beats */

const { deck, chapter, beat } = deckOf(
  "lines",
  "A text between a span and a link",
);

chapter("Template");
beat("", "", lines());
beat(
  "A step to the right means “inside”.",
  "The parser counts the gaps at the start of a line. These three lines stand two gaps further right than p, so all three are inside p, side by side.",
  stack(lines({ steps: true }), listing(NEST, { 2: "", 3: "" })),
);
beat(
  "Nothing here can change.",
  "All the words are fixed. So the compiler writes an update function with nothing in it. It always gives back an empty list: there is no work.",
  stack(
    lines(),
    program("plain", PLAIN_DIFF, {}, { 3: '<b class="v">[]</b>' }),
  ),
);
beat(
  "Now one word becomes a blank.",
  "<code>{name}</code> is filled from the data. First it is Ann, later it is Bob. We want to change this one place, and leave the span, the link and p alone.",
  stack(
    lines({ hole: true }),
    `<div class="change is-tall">${card("page", sentence("page", "Ann", "", 600), 500)}${arrow("down", "down", 1300)}${card("page:2", sentence("page:2", "Bob", "new", 1500), 1400)}</div>`,
  ),
);

chapter("Boxes");
beat(
  "Four lines become six boxes.",
  "Every <b class='c-tag'>tag</b> is a box and every <b class='c-text'>text</b> is a box. <code>span this is text</code> gives two: the span, and the text inside it. The address of the link is no box. It is a label on <code>a</code>.",
  board({}),
);
beat(
  "Each box gets a number.",
  "The parser counts while it reads, and it starts with 0. A number belongs to its box for good. Later we can say “change number 3”, and it is clear which box we mean.",
  stack(
    board({ numbers: "count" }),
    listing(NUMBER, { 0: '<b class="v">0, 1, 2, 3, 4, 5</b>' }),
  ),
);

chapter("Reads");
const readsText = {
  2: "reads nothing",
  3: "reads <b>name</b>",
  5: "reads nothing",
} as const;
beat(
  "Which text needs the data?",
  "2 and 5 are plain words, so they need nothing. In 3 there is a blank. It can be filled only when somebody brings <code>name</code>.",
  stack(
    board({ numbers: "there", says: readsText, later: [2, 5, 3], on: [3] }),
    listing(READS, { 0: "", 1: '<b class="v">name</b>' }),
  ),
);
const reads = {
  ...readsText,
  0: "reads <b>name</b>, because of 3",
  1: "reads nothing",
  4: "reads nothing",
} as const;
beat(
  "A tag reads what its children read.",
  "Inside the span and inside the link there are only plain words, so both read nothing. Inside <code>p</code> is number 3, so p reads <code>name</code> too. This is the dependency graph.",
  stack(
    board({ numbers: "there", says: reads, later: [1, 4, 0], on: [0, 3] }),
    listing(READS, { 2: "", 3: '<b class="v">name</b>' }),
  ),
);
beat(
  "Reads nothing? Then it cannot change.",
  "The compiler goes from box to box and leaves at once when a box reads nothing. It does not even go into the span and the link, and writes no update code for them.",
  stack(
    board({ numbers: "there", says: reads, off: [1, 2, 4, 5], on: [0, 3] }),
    listing(SKIP, { 0: "", 1: '<b class="v">1 and 4 leave here</b>' }),
  ),
);
beat(
  "So this is the whole update function.",
  "Look for the span or for the link. They are not in it. There is one question about <code>name</code>, and one order for number <b class='c-hole'>3</b>.",
  program("diff2", MIDDLE_DIFF, RUNS, { 3: "", 8: "" }),
);

chapter("Page");
beat(
  "The first time, everything is made.",
  "<code>render</code> runs once with Ann. The browser gets a real <code>&lt;p&gt;</code>, <code>&lt;span&gt;</code> and <code>&lt;a&gt;</code>, and three texts. These six things stay on the page from now on.",
  board({
    name: "Ann",
    numbers: "there",
    page: true,
    says: { 2: "a text", 3: "a text", 5: "a text" },
  }),
);
const ids = {
  0: "no id",
  1: "no id",
  2: "no id",
  3: 'id: "3"',
  4: "no id",
  5: "no id",
};
beat(
  "Only number 3 gets a name tag.",
  "The compiler knows that only 3 can change, so <code>render</code> gives it an <code>id</code>. The others get none, because nobody will ever call them.",
  stack(
    board({
      name: "Ann",
      numbers: "there",
      page: true,
      says: ids,
      later: [0, 1, 2, 3, 4, 5],
      on: [3],
    }),
    listing(MARK, { 0: yes }),
  ),
);
beat(
  "The page writes it into a notebook.",
  "One line: “3 is this text”. It points straight at the text in the browser. Later nobody has to search through the paragraph.",
  stack(
    board({ name: "Ann", numbers: "there", page: true, says: ids, on: [3] }),
    `<div class="beside">${listing(NOTE, { 0: yes, 1: '<b class="v">"3"</b>' })}${notebook()}</div>`,
  ),
);
beat(
  "Careful: the lines are glued together.",
  'The end of a line makes no gap on the page. Two gaps after the bar put one in front of the text, and <code>{" "}</code> puts one at its end. Or the style sheet makes the gaps, as on the other slides.',
  stack(
    card(
      "page",
      `<span class="para is-glued"><u>${symbols([FIRST.words[0], FIRST.last[1]], "page", "ink")}</u><span>${symbols(MIDDLE.words, "page", "ink")}${word("page:name", "Ann", "c-hole")}</span><s>${symbols([LAST.words[0], LAST.last[1]], "page", "c-tag")}</s></span>`,
    ),
    `<div class="fix">${box("fix", "value c-text", word("fix:v", keep(GAPS), "ink", 500), 400)}</div>`,
    card(
      "page:2",
      `<span class="para is-glued"><u>${symbols([FIRST.words[0], FIRST.last[1]], "page:2", "ink", 700)}</u><span>${word("gap:1", "&nbsp;", "own is-seen", 1200)}${symbols(MIDDLE.words, "page:2", "ink", 700)}${word("page:2:name", "Ann", "c-hole", 800)}${word("gap:2", "&nbsp;", "own is-seen", 1200)}</span><s>${symbols([LAST.words[0], LAST.last[1]], "page:2", "c-tag", 700)}</s></span>`,
      600,
    ),
    listing(BAR, { 1: "" }),
  ),
);

chapter("Update");
beat(
  "Bob comes. Is the name another one?",
  "<code>diff</code> gets the old data and the new data. It asks its one question. If the answer is no, it is finished here.",
  stack(
    states(),
    program("diff2", MIDDLE_DIFF, RUNS, {
      3: `<b class="v">"Ann" !== "Bob"</b> ${yes}`,
    }),
  ),
);
beat(
  "Write one order for number 3.",
  "Both texts of box 3 are put together. “and this is” stands in the same text as the name, so it comes along. They are different, so one order goes on the list. Programmers call it a patch.",
  stack(
    program("diff2", MIDDLE_DIFF, RUNS, {
      4: '<b class="v">"and this is Ann"</b>',
      5: '<b class="v">"and this is Bob"</b>',
      6: yes,
      7: "",
      8: "",
    }),
    box(
      "patch",
      "patch",
      word("patch:v", order("middle", "Bob"), "", 1300),
      1200,
    ),
  ),
);
const quiet = "not touched";
beat(
  "Find 3 in the notebook. Change this text.",
  "The browser replaces the letters of one text. It does not touch the paragraph, the span or the link. They are still the same things as at the start.",
  stack(
    box("patch", "patch", word("patch:v", order("middle", "Bob"))),
    board({
      name: "Bob",
      fresh: true,
      numbers: "there",
      page: true,
      says: {
        0: quiet,
        1: quiet,
        2: quiet,
        3: "<b>new letters</b>",
        4: quiet,
        5: quiet,
      },
      later: [3, 0, 1, 2, 4, 5],
      off: [1, 2, 4, 5],
      on: [3],
    }),
    `<div class="beside">${listing(APPLY, { 0: '<b class="v">the text of 3</b>', 1: '<b class="v">"and this is Bob"</b>' })}${notebook(true)}</div>`,
  ),
);
beat(
  "Do not believe me. Count it.",
  "This paragraph is a real pavlus page. The browser itself reports every change in it, and the numbers below count the reports. Press the names.",
  live("middle"),
);

chapter("Move");
beat(
  "Put the blank into the span.",
  "Now the line is <code>span this is {name}</code>. Box 2 reads the name, so the span and p read it too. The order goes to number 2. Nobody asks the middle text or the link.",
  live("first"),
);
beat(
  "Put the blank into the link.",
  "Now the last line ends with <code>and this is {name}</code>. The order goes to number 5. The words of the link change, but the link itself and its address stay.",
  live("last"),
);
beat(
  "Put the blank into the address.",
  "With <code>a(href=url)</code> the address comes from the data, and no text changes. The link itself has the id now, number 4. The order says <code>attr</code>: write a new <code>href</code>. For Bob it is <code>/bob</code>.",
  live("href"),
);

chapter("All");
const text = (t: { words: Span; last: Span }, hole = false): string =>
  `${symbols(t.words, "all")}${hole ? symbols(HOLE, "all") : symbols(t.last, "all")}`;
const rows: [string, string, string, string, string, string][] = [
  [
    symbols(P, "all"),
    "<b>name</b>, from 3",
    "if (prev.name !== next.name)",
    "&lt;p&gt;",
    "no",
    "stays",
  ],
  [symbols(SPAN, "all"), "nothing", "none", "&lt;span&gt;", "no", "stays"],
  [text(FIRST), "nothing", "none", "text", "no", "stays"],
  [
    text(MIDDLE, true),
    "<b>name</b>",
    'patches.push({ … id: "3" … })',
    "text",
    '<b>"3"</b>',
    "<b>new letters</b>",
  ],
  [
    `${symbols(A, "all")}${word("all:gap", "&nbsp;")}${symbols(HREF, "all")}`,
    "nothing",
    "none",
    "&lt;a&gt;",
    "no",
    "stays",
  ],
  [text(LAST), "nothing", "none", "text", "no", "stays"],
];
const head = [
  "",
  "box",
  "reads",
  "update code",
  "on the page",
  "id",
  "Ann → Bob",
];
const deep = [0, 1, 2, 1, 1, 2];
beat(
  "All six boxes in one table.",
  "Read a row from left to right. Only row 3 goes all the way: it reads the data, so it has code, so it has an id, so it can change alone.",
  `<div class="all"><table class="sum"><thead><tr>${head.map((h, i) => `<th class="s${i}">${h ? word(`h:${i}`, h, "label") : ""}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      ([name, ...cells], r) =>
        `<tr${r === 3 ? ' class="is-on"' : ""} style="--d:1700"><td class="s0">${word(`no:${r}`, String(r), "num")}</td><td class="s1" style="--deep:${deep[r]}">${name}</td>${cells.map((c, i) => `<td class="s${i + 2}">${word(`c:${r}:${i}`, c, /^(nothing|none|no|stays)$/.test(c) ? "soft" : "", 250 + i * 250)}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>${more(1800)}</div>`,
);

export const LINES = deck;
