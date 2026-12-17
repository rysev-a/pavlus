/**
 * The third deck: one id from the template to the page. Where it is written
 * down, who keeps it, and where it is not.
 */
import {
  arrow,
  type Box,
  box,
  castOf,
  code,
  deckOf,
  esc,
  inside,
  listing,
  literal,
  more,
  type Span,
  stack,
  tree,
  word,
  yes,
} from "./deck.ts";
import {
  BOOK,
  COUNT,
  FIND,
  FORGET,
  ids,
  LIST,
  LIST_SUFFIX,
  PARENT,
  REMEMBER,
  TAG_FIRST,
  TYPED,
  USER,
  USER_AST,
  USER_DIFF,
  USER_NOTES,
  USER_RENDER,
  WHO,
} from "./ids.ts";
import {
  choice,
  type Exhibit,
  htmlLine,
  memory,
  opening,
  type Snapshot,
  thingsOf,
} from "./memory.ts";

/* ------------------------------------------------------------- the symbols */

const SOURCE = TYPED.template;
const span = (s: string): Span => [
  SOURCE.indexOf(s),
  SOURCE.indexOf(s) + s.length,
];
const P: Span = [0, 1];
const SPAN = span("span");
const TEXT = span("Text");
const USER_ = span("User ");
const HOLE = span("{name}");
const NAME: Span = [HOLE[0] + 1, HOLE[1] - 1];

const { symbols, program } = castOf(SOURCE, (i) =>
  inside(i, P) || inside(i, SPAN)
    ? "c-tag"
    : inside(i, HOLE)
      ? "c-hole"
      : "c-text",
);
const RUNS = { p: P, span: SPAN, text: TEXT, user: USER_, name: NAME };

/** The three lines; `bar` makes the last one a text. */
const lines = (bar: boolean): string =>
  `<div class="tpl is-big" data-lead>
    <div>${symbols(P, "line")}</div>
    <div>${code("s:1", "  ")}${symbols(SPAN, "line")}${code("s:2", " ")}${symbols(TEXT, "line")}</div>
    <div>${code("s:3", "  ")}${bar ? word("bar", "|&nbsp;", "ink", 200) : ""}${symbols(USER_, "line", bar ? "c-text" : "c-tag")}${symbols(HOLE, "line")}</div>
  </div>`;

const good = (): Box => ({
  id: 0,
  kind: "tag",
  html: symbols(P, "board"),
  kids: [
    {
      id: 1,
      kind: "tag",
      html: symbols(SPAN, "board"),
      kids: [{ id: 2, kind: "text", html: symbols(TEXT, "board") }],
    },
    {
      id: 3,
      kind: "hole",
      html: `${symbols(USER_, "board")}${symbols(HOLE, "board")}`,
    },
  ],
});
const wrong = (): Box => {
  const root = good();
  root.kids![1] = {
    id: 3,
    kind: "tag",
    html: symbols(USER_, "board", "c-tag"),
    kids: [{ id: 4, kind: "hole", html: symbols(HOLE, "board") }],
  };
  return root;
};

const html = (key: string, text: string): string =>
  box(key, "patch", word(`${key}:v`, esc(text), "", 350), 250);

const ann = { name: "Ann" };
const bob = { name: "Bob" };
const annThings = thingsOf(USER.view, ann);
const bobThings = thingsOf(USER.view, bob);
const order = (): string =>
  box("order", "patch", word("order:v", literal(USER.diff(ann, bob)[0]), ""));

/* -------------------------------------------------------------- the live page */

export const ID_LIVE: Exhibit = {
  first: ann,
  page: { kind: "id", view: USER.view },
  draw: (s: Snapshot) => `<div class="live is-memory" data-memory="id">
    <div class="choices">${choice(s, "name", [
      ["Ann", "Ann"],
      ["Bob", "Bob"],
      ["Mia", "Mia"],
    ])}<div class="choice"><button type="button" class="t" data-t="mount" data-act="mount">${s.mounted ? "Take the page away" : "Build it again"}</button></div></div>
    <div class="page slot"></div>
    ${
      s.mounted
        ? memory(s.things, { fresh: s.fresh })
        : `<div class="memory is-empty">${box("book", "book", `${word("book:name", "notebook <code>nodes</code>", "label")}${word("book:empty", "empty", "says", 300)}`)}</div>`
    }
    ${htmlLine(s)}
    ${box("patch", "patch", word(`patches:${s.patches.replace(/"/g, "")}`, `patches: ${esc(s.patches)}`))}
  </div>`,
};

/* -------------------------------------------------------------------- beats */

const { deck, chapter, beat } = deckOf("id", "What is an id?");

chapter("Template");
beat("", "", lines(false));
beat(
  "Careful: here User is a tag.",
  "A line that starts with a letter starts with a tag. So the parser reads <code>User</code> like <code>span</code>, and the page gets a strange <code>&lt;User&gt;</code> with only the name in it.",
  stack(
    tree(wrong(), { numbers: "there", on: [3] }),
    html("html", TYPED.html(ann)),
    listing(TAG_FIRST, { 0: '<b class="v">"User"</b>' }),
  ),
);
beat(
  "The bar says: this is text.",
  "With <code>|</code> in front, “User” is a word on the page. From here on we use this line.",
  lines(true),
);

chapter("Number");
beat(
  "An id starts as a number.",
  "The parser counts the boxes while it reads. <code>p</code> is 0, <code>span</code> is 1, “Text” is 2, and our text is <b class='c-id'>3</b>. This number will become the id.",
  stack(
    tree(good(), { numbers: "count" }),
    listing(COUNT, { 0: '<b class="v">0, 1, 2, 3</b>' }),
  ),
);
beat(
  "First place: the data.",
  'The number stands in the data of the template as <code>nid</code>, “node id”. Do not mix it up with <code>k: "id"</code> in the note: that one means “a name”, and it is another thing.',
  program("idast", USER_AST, RUNS, { 5: "" }),
);

chapter("Code");
beat(
  "Second place: the function render.",
  'Yes, the id is in the result function. The compiler writes <code>"3"</code> into the code, as fixed as the word “User”. When the page runs, nobody counts again.',
  program("idrender", USER_RENDER, RUNS, { 7: "" }),
);
beat(
  "Third place: the function diff.",
  'The same <code>"3"</code> stands here too. Both functions were written from the same data, so they mean the same box. They never have to talk to each other.',
  program("iddiff", USER_DIFF, RUNS, { 8: "" }),
);
beat(
  "Why do 0, 1 and 2 have no id?",
  "Every box has a number, but only a box that can change gets an id in the code. The compiler asks one question: is there something else than plain words in it?",
  stack(
    tree(good(), {
      numbers: "there",
      says: {
        0: "number, no id",
        1: "number, no id",
        2: "number, no id",
        3: 'id: <b class="c-id">"3"</b>',
      },
      off: [1, 2],
      on: [3],
    }),
    listing(WHO, { 0: yes, 1: '<b class="v">id: … "3"</b>' }),
  ),
);

chapter("Page");
beat(
  "render gives back notes, not a page.",
  "The notes say what to build. The id is one field of a note. The function remembers nothing: call it again and you get new notes with the same id.",
  program("idnotes", USER_NOTES, RUNS, { 4: "" }),
);
beat(
  "The DOM plugin builds the page.",
  "It reads the notes and makes real things in the browser. When a note has an id, the plugin writes a line in its notebook: <b class='c-id'>\"3\"</b> is this text.",
  stack(
    memory(annThings, { fresh: ["3"], on: ["3"] }),
    listing(REMEMBER, { 0: yes, 1: '<b class="v">"3"</b>' }),
  ),
);
beat(
  "The notebook is where the id lives.",
  "It is a <code>Map</code> from an id to a real node, in the memory of the DOM plugin. Each mounted page has its own. <code>Map</code> gives the node at once, without a search.",
  stack(memory(annThings, { on: ["3"] }), listing(BOOK, { 2: "" })),
);
beat(
  "The id is not in the HTML.",
  "Open the page in the inspector: there is no “3”. Our id has nothing to do with the HTML attribute <code>id</code>, so you can use that one freely.",
  stack(memory(annThings), html("html", USER.html(ann))),
);

chapter("Update");
beat(
  "Bob comes. diff writes an order.",
  'The order names the box by its id. <code>diff</code> has never seen the page. It only knows <code>"3"</code>, because the compiler wrote it there.',
  stack(order(), memory(annThings, { on: ["3"] }), listing(FIND, {})),
);
beat(
  "The plugin looks into the notebook.",
  "<b class='c-id'>\"3\"</b> leads to the text, and the text gets new letters. The line in the notebook stays as it is: it is still the same text.",
  stack(
    order(),
    memory(bobThings, { on: ["3"], fresh: ["3"] }),
    listing(FIND, {
      0: '<b class="v">the text</b>',
      1: '<b class="v">"User Bob"</b>',
    }),
  ),
);
beat(
  "Look into the real notebook.",
  "This is a real pavlus page, and the notebook is read from the memory of the plugin. When the page goes away, its lines go away too.",
  ID_LIVE.draw(opening(USER.view, ann, USER.html(ann))),
);

chapter("Copies");
const listIds = ids(LIST, { users: [{ id: 7, name: "Ann" }] });
const childIds = ids(PARENT, { card: USER.view, name: "Ann" });
export const COPIES = [
  { what: "the page itself", prefix: "", own: "3", id: ids(USER, ann)[0] },
  {
    what: "in a list, the row of user 7",
    prefix: "#7",
    own: "4",
    id: listIds.find((x) => /^#7\d+$/.test(x))!,
  },
  {
    what: "inside another component, as its box 1",
    prefix: "/1",
    own: "3",
    id: childIds.find((x) => x.startsWith("/"))!,
  },
];
beat(
  "What is idSuffix for?",
  'One template can be on the page many times. Then <code>"3"</code> is not enough, so each copy gets something in front of it. For the page itself it is empty. In spite of its name it stands at the beginning.',
  `<div class="copies">${COPIES.map(
    (c, i) =>
      `<section>${word(`copy:${i}`, c.what, "says", i * 350)}<div>${word(`copy:${i}:a`, `"${c.prefix}"`, "ink", i * 350 + 100)}${code(`copy:${i}:p`, " + ", i * 350 + 100)}${word(`copy:${i}:b`, `"${c.own}"`, "c-id", i * 350 + 100)}${arrow(`copy:${i}:to`, "", i * 350 + 200)}${word(`copy:${i}:c`, `"${c.id}"`, "c-id mark", i * 350 + 300)}</div></section>`,
  ).join(
    "",
  )}${program("idlist", LIST_SUFFIX, {}, { 1: '<b class="v">"#7"</b>' })}</div>`,
);
beat(
  "When a thing goes, its line goes.",
  "A row leaves the list, or an <code>if</code> closes: the plugin takes the node out of the page and crosses its id out. The next example shows it.",
  stack(
    memory(annThings),
    listing(FORGET, { 0: '<b class="v">"3"</b>', 2: "" }),
  ),
);

chapter("All");
const rows: [string, string, string, string][] = [
  ["the data", "nid: <b>3</b>", "while compiling", "parser.ts"],
  ["render", 'id: idSuffix + <b>"3"</b>', "for good, in the code", "render.ts"],
  ["diff", 'id: idSuffix + <b>"3"</b>', "for good, in the code", "diff.ts"],
  ["a note", '{ t: "text", id: <b>"3"</b>, … }', "a moment", "from render"],
  [
    "the notebook",
    '<b>"3"</b> → the text',
    "as long as the text",
    "dom/mod.ts",
  ],
  ["an order", '{ op: "text", id: <b>"3"</b>, … }', "a moment", "from diff"],
  ["the HTML", "nothing", "never", ""],
];
const head = ["where", "what stands there", "how long", "who"];
beat(
  "Seven places to look for “3”.",
  "The id is fixed in the two functions. Only the notebook joins it to a real thing on the page.",
  `<div class="all"><table class="sum is-ids"><thead><tr>${head.map((h, i) => `<th class="s${i}">${word(`h:${i}`, h, "label")}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      (cells, r) =>
        `<tr${r === 4 ? ' class="is-on"' : ""} style="--d:1600">${cells.map((c, i) => `<td class="s${i}">${word(`c:${r}:${i}`, c, /^(nothing|never)$/.test(c) ? "soft" : "", 100 + r * 120)}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>${more(1800)}</div>`,
);

export const ID_DECK = deck;
