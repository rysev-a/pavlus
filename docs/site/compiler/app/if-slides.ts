/**
 * The fourth deck: an `if` between a span and a text. How two invisible
 * markers keep a place free, and which order each change of the data makes.
 */
import {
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
} from "./deck.ts";
import {
  MARKER,
  SHOW,
  SHOW_INSIDE,
  SHOW_LAST,
  SHOW_RENDER,
  SHOW_STATE,
  SHOW_SWITCH,
} from "./ids.ts";
import {
  choice,
  type Exhibit,
  htmlLine,
  memory,
  opening,
  type Snapshot,
  type State,
  thingsOf,
} from "./memory.ts";

const SOURCE = SHOW.template;
const span = (s: string): Span => [
  SOURCE.indexOf(s),
  SOURCE.indexOf(s) + s.length,
];
const P: Span = [0, 1];
const SPAN = span("span");
const TEXT = span("text");
const IF = span("if");
const TEST = span("isShow");
const USER = span("{userName}");
const PRODUCT = span("{productName}");
const name = ([from, to]: Span): Span => [from + 1, to - 1];

const { symbols, program } = castOf(SOURCE, (i) =>
  inside(i, P) || inside(i, SPAN)
    ? "c-tag"
    : inside(i, IF)
      ? "c-block"
      : inside(i, TEXT)
        ? "c-text"
        : "c-hole",
);
const RUNS = { show: TEST, user: name(USER), product: name(PRODUCT) };

const lines = (): string =>
  `<div class="tpl is-big" data-lead>
    <div>${symbols(P, "line")}</div>
    <div>${code("s:1", "  ")}${symbols(SPAN, "line")}${code("s:2", " ")}${symbols(TEXT, "line")}</div>
    <div>${code("s:3", "  ")}${symbols(IF, "line")}${code("s:4", " ")}${symbols(TEST, "line")}</div>
    <div>${code("s:5", "    ")}${symbols(USER, "line")}</div>
    <div>${code("s:6", "  ")}${symbols(PRODUCT, "line")}</div>
  </div>`;

const boxes = (): Box => ({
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
      kind: "block",
      html: `${symbols(IF, "board")}${code("if:gap", " ")}${symbols(TEST, "board")}`,
      kids: [{ id: 4, kind: "hole", html: symbols(USER, "board") }],
    },
    { id: 5, kind: "hole", html: symbols(PRODUCT, "board") },
  ],
});

/* --------------------------------------------------------------- the changes */

const hidden = SHOW_STATE;
const shown = { ...hidden, isShow: true };
const renamed = { ...shown, userName: "Bob" };
const closed = { ...renamed, isShow: false };
const eva = { ...closed, userName: "Eva" };
const milk = { ...eva, productName: "Milk" };

const things = (s: State) => thingsOf(SHOW.view, s);
const order = (prev: State, next: State): string => {
  const patches = SHOW.diff(prev, next);
  const text = patches.length ? literal(patches[0]) : "[]";
  return box(
    "order",
    "patch",
    word(`order:${text.replace(/"/g, "")}`, esc(text), "", 300),
  );
};
/** What changed in the data. */
const data = (field: string, from: unknown, to: unknown): string =>
  `<div class="data">${word(`d:${field}:${from}`, `${field}: ${esc(literal(from))}`, "soft")}${word(`d:to:${field}:${to}`, "→", "soft", 150)}${word(`d:${field}:to:${to}`, esc(literal(to)), "c-hole", 250)}</div>`;

/* ------------------------------------------------------------- the live page */

export const IF_LIVE: Exhibit = {
  first: hidden,
  page: { kind: "id", view: SHOW.view },
  draw: (s: Snapshot) => `<div class="live is-memory" data-memory="if">
    <div class="choices">${choice(s, "isShow", [
      ["yes", true],
      ["no", false],
    ])}${choice(s, "userName", [
      ["Ann", "Ann"],
      ["Bob", "Bob"],
    ])}${choice(s, "productName", [
      ["Tea", "Tea"],
      ["Milk", "Milk"],
    ])}</div>
    <div class="page slot"></div>
    ${memory(s.things, { fresh: s.fresh })}
    ${htmlLine(s)}
    ${box("patch", "patch", word(`patches:${s.patches.replace(/"/g, "")}`, `patches: ${esc(s.patches)}`))}
  </div>`,
};

/** The page as HTML, with the markers in it. */
export const marked = (s: State): string =>
  SHOW.html(s).replace(
    /<\/span>(.*)<\/p>/,
    () =>
      `</span><!---->${s.isShow ? s.userName : ""}<!---->${s.productName}</p>`,
  );

/* -------------------------------------------------------------------- beats */

const { deck, chapter, beat } = deckOf("if", "An if and two markers");

chapter("Template");
beat("", "", lines());
beat(
  "Two names and one question.",
  "<code>userName</code> and <code>productName</code> are shown on the page. <code>isShow</code> is never shown. It is a question, yes or no: shall the line inside the <code>if</code> be there?",
  `<div class="answers">${(
    [
      [hidden, "isShow: false"],
      [shown, "isShow: true"],
    ] as const
  )
    .map(
      ([s, label], i) =>
        `<section>${word(`a:${i}`, label, "label", i * 400)}${memory(
          things(s)
            .filter((t) => t.kind !== "flag")
            .map((t) => ({ ...t, id: undefined, tag: t.tag })),
          { book: false },
        ).replace(/data-([kt])="/g, `data-$1="${i}:`)}</section>`,
    )
    .join("")}</div>`,
);

chapter("Boxes");
beat(
  "The if is a box too.",
  "It has a number like all the others, 3, and our line is inside it. But it is no thing on the page. Nobody will ever see an “if” there.",
  tree(boxes(), { numbers: "count" }),
);
beat(
  "Who reads what?",
  "4 reads <code>userName</code> and 5 reads <code>productName</code>. The <code>if</code> reads its question and all that its child reads. <code>p</code> reads everything.",
  tree(boxes(), {
    numbers: "there",
    says: {
      0: "reads <b>isShow</b>, <b>userName</b>, <b>productName</b>",
      1: "reads nothing",
      2: "reads nothing",
      3: "reads <b>isShow</b>, <b>userName</b>",
      4: "reads <b>userName</b>",
      5: "reads <b>productName</b>",
    },
    later: [2, 4, 5, 1, 3, 0],
    off: [1, 2],
  }),
);

chapter("Flags");
beat(
  "How do you point at nothing?",
  "The answer is no, so the user name is not on the page. But it may come later, and then it must stand exactly here, between the span and Tea. Which thing could we point at?",
  `<div class="missing">${memory(
    [
      things(hidden)[0],
      { kind: "text", text: "?" },
      { ...things(hidden)[3], id: undefined },
    ],
    { book: false },
  )}</div>`,
);
beat(
  "Put two flags around the place.",
  "The flags are empty comments, <code>&lt;!----&gt;</code>. You cannot see them on the page, but they are real things. One stands at the start of the <code>if</code> and one at its end.",
  stack(
    memory(things(hidden), { fresh: ["3s", "3e"] }),
    listing(MARKER, { 0: "" }),
  ),
);
beat(
  "The flags have ids: 3s and 3e.",
  "Number 3 is the <code>if</code>, <b>s</b> is for start and <b>e</b> for end. They are in the code of <code>render</code> like every id. Our text 4 is made only when the answer is yes.",
  program("ifrender", SHOW_RENDER, RUNS, { 0: "", 5: "" }),
);

chapter("Update");
beat(
  "The answer becomes yes: insert.",
  "The order says: put a new text in front of <b class='c-id'>\"3e\"</b>. The plugin finds the flag, puts Ann there, and writes a new line into the notebook: <b class='c-id'>\"4\"</b>.",
  stack(
    `<div class="change-of">${data("isShow", false, true)}${order(hidden, shown)}</div>`,
    memory(things(shown), { fresh: ["4"], on: ["3e", "4"] }),
    program("ifswitch", SHOW_SWITCH, RUNS, {
      0: '<b class="v">-1, nothing</b>',
      1: '<b class="v">0, the first line</b>',
      6: "",
      7: "",
    }),
  ),
);
beat(
  "The name changes: only text 4.",
  "The answer is yes before and after, so the place stays as it is. Inside it <code>diff</code> works like in the last example: one text, one id, one order.",
  stack(
    `<div class="change-of">${data("userName", "Ann", "Bob")}${order(shown, renamed)}</div>`,
    memory(things(renamed), { on: ["4"], fresh: ["4"] }),
    program("ifinside", SHOW_INSIDE, RUNS, { 2: "", 3: "", 4: "" }),
  ),
);
beat(
  "The answer becomes no: clear.",
  "The order says: take away all that stands between <b class='c-id'>\"3s\"</b> and <b class='c-id'>\"3e\"</b>. The text goes, and its line <b class='c-id'>\"4\"</b> goes from the notebook. The flags stay for the next time.",
  stack(
    `<div class="change-of">${data("isShow", true, false)}${order(renamed, closed)}</div>`,
    memory(things(closed), { on: ["3s", "3e"] }),
    program("ifswitch", SHOW_SWITCH, RUNS, {
      0: '<b class="v">0, the first line</b>',
      1: '<b class="v">-1, nothing</b>',
      3: "",
      4: "",
    }),
  ),
);
beat(
  "The name changes while it is hidden.",
  "The data has a new name, but the list of orders is empty. There is no text 4 to change. When the answer is yes again, the new text is made with the new name.",
  stack(
    `<div class="change-of">${data("userName", "Bob", "Eva")}${order(closed, eva)}</div>`,
    memory(things(eva)),
    program("ifinside", SHOW_INSIDE, RUNS, { 1: '<b class="v">-1, so no</b>' }),
  ),
);
beat(
  "The product changes: only text 5.",
  "The <code>if</code> has its own question in front, and the answer is “nothing new for you”. So <code>diff</code> does not even look inside it and goes on to text 5.",
  stack(
    `<div class="change-of">${data("productName", "Tea", "Milk")}${order(eva, milk)}</div>`,
    memory(things(milk), { on: ["5"], fresh: ["5"] }),
    program("iflast", SHOW_LAST, RUNS, {
      1: '<b class="no">no</b>',
      2: '<b class="yes">yes</b>',
      3: "",
      4: "",
    }),
  ),
);

chapter("Try");
beat(
  "Change the data yourself.",
  "A real page, its real HTML, and the real notebook of the plugin. Open the <code>if</code> and close it, and watch the line <b class='c-id'>\"4\"</b> come and go.",
  IF_LIVE.draw(opening(SHOW.view, hidden, marked(hidden))),
);

chapter("All");
const rows: [State, State, string, string, string][] = [
  [
    hidden,
    shown,
    "isShow: yes",
    "a new text before the end flag",
    '+ <b>"4"</b>',
  ],
  [shown, renamed, "userName, shown", "new letters in text 4", "stays"],
  [renamed, closed, "isShow: no", "all between the flags goes", '− <b>"4"</b>'],
  [closed, eva, "userName, hidden", "nothing", "stays"],
  [eva, milk, "productName", "new letters in text 5", "stays"],
];
const head = ["what changes", "the order", "on the page", "notebook"];
const brief = (prev: State, next: State): string => {
  const [p] = SHOW.diff(prev, next);
  if (!p) return "none";
  return p.op === "insert"
    ? "parent" in p
      ? `append to <b>"${p.parent}"</b>`
      : `insert, before <b>"${p.before}"</b>`
    : p.op === "clear"
      ? `clear, <b>"${p.from}"</b> to <b>"${p.to}"</b>`
      : `${p.op}, <b>"${"id" in p ? p.id : ""}"</b>`;
};
beat(
  "Five changes, five answers.",
  "The span is in none of them. The flags stay where they are the whole time, and they keep the place.",
  `<div class="all"><table class="sum is-ids"><thead><tr>${head.map((h, i) => `<th class="s${i}">${word(`h:${i}`, h, "label")}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      ([prev, next, what, page, book], r) =>
        `<tr>${[what, brief(prev, next), page, book].map((c, i) => `<td class="s${i}">${word(`c:${r}:${i}`, c, /^(nothing|none|stays)$/.test(c) ? "soft" : "", 100 + r * 200)}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>${more(1600)}</div>`,
);

export const IF_DECK = deck;
