/**
 * The fifth deck: updates without ids. The compiler counts where each node
 * stands, writes out every way an `if` can go, and `diff` gives back orders
 * with a place in them. The compiler is the experiment in `position.ts`.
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
import type { Listing } from "./hello.ts";
import { plainView, SHOW, SHOW_STATE, USER } from "./ids.ts";
import {
  choice,
  type Exhibit,
  htmlLine,
  memory,
  type Snapshot,
  type State,
  type Thing,
  thingsIn,
  thingsOf,
} from "./memory.ts";
import { carryOut, compilePlaces, looks, type Note } from "./position.ts";

export const USER_PLACES = compilePlaces(USER.template);
export const SHOW_PLACES = compilePlaces(SHOW.template);

/* ------------------------------------------------------------- the symbols */

/** Both templates play, the second one after the first. */
export const PLACE_ACTORS = `${USER.template}\n${SHOW.template}`;
const SECOND = USER.template.length + 1;
const span = (s: string, from = 0): Span => {
  const i = PLACE_ACTORS.indexOf(s, from);
  return [i, i + s.length];
};
const P: Span = [0, 1];
const SPAN = span("span");
const TEXT = span("Text");
const USER_ = span("User ");
const HOLE = span("{name}");
const NAME: Span = [HOLE[0] + 1, HOLE[1] - 1];
const P2: Span = [SECOND, SECOND + 1];
const SPAN2 = span("span", SECOND);
const TEXT2 = span("text", SECOND);
const IF = span("if", SECOND);
const TEST = span("isShow", SECOND);
const USER2 = span("{userName}", SECOND);
const PRODUCT = span("{productName}", SECOND);
const bare = ([from, to]: Span): Span => [from + 1, to - 1];

const { symbols, program } = castOf(PLACE_ACTORS, (i) =>
  [P, SPAN, P2, SPAN2].some((s) => inside(i, s))
    ? "c-tag"
    : inside(i, IF)
      ? "c-block"
      : [TEXT, USER_, TEXT2].some((s) => inside(i, s))
        ? "c-text"
        : "c-hole",
);
const RUNS = { p: P, span: SPAN, text: TEXT, user: USER_, name: NAME };
const RUNS2 = { show: TEST, user: bare(USER2), product: bare(PRODUCT) };

/* ------------------------------------------------------------- the programs */

export const PLACE_RENDER = [
  "function render(state) {",
  "  return [",
  '    { t: "el", tag: "«p»", children: [',
  '      { t: "el", tag: "«span»", children: [',
  '        { t: "text", text: "«text»" },',
  "      ] },",
  '      { t: "text", text: "«user»" + toText(state.«name») },',
  "    ] },",
  "  ];",
  "}",
];
export const PLACE_DIFF = [
  "function diff(prev, next) {",
  "  const patches = [];",
  "  if (prev.«name» !== next.«name»)",
  '    patches.push({ op: "text", at: ⟨[0, 1]⟩,',
  '      text: "«user»" + toText(next.«name») });',
  "  return patches;",
  "}",
];
export const PLACE_STORIES = [
  "if (prev.«show») {",
  "  if (next.«show») {",
  "    // stays: look inside",
  "    if (prev.«user» !== next.«user»)",
  '      patches.push({ op: "text", at: ⟨[0, 1]⟩, … });',
  "  } else {",
  "    // goes: ask nothing inside",
  '    patches.push({ op: "remove", at: ⟨[0, 1]⟩, count: 1 });',
  "  }",
  "} else if (next.«show») {",
  "  // comes: made from the new data",
  '  patches.push({ op: "insert", at: ⟨[0, 1]⟩, nodes: [',
  '    { t: "text", text: "" + toText(next.«user») },',
  "  ] });",
  "}",
];
export const PLACE_AFTER = [
  "if (prev.«product» !== next.«product»)",
  '  patches.push({ op: "text",',
  "    at: ⟨[0, next.isShow ? 2 : 1]⟩,",
  '    text: "" + toText(next.«product») });',
];

/** Lines of the experiment itself. */
export const COUNTING: Listing = {
  file: "docs/site/compiler/app/position.ts",
  lines: [
    "return nodes.flatMap((n) => {",
    "  … update(n, parent, here);",
    "  const { fixed, dynamic } = sizeOf([n]);",
    "  here.fixed += fixed;",
  ],
};
export const WALK: Listing = {
  file: "docs/site/compiler/frontend/place.ts",
  lines: [
    "let node = root;",
    "for (const i of at) node = node.childNodes[i];",
    "return node;",
    "nodeAt(root, o.at).textContent = o.text;",
  ],
};
export const PLACE_LISTINGS = [COUNTING, WALK];

/* ------------------------------------------------------------- the pictures */

const lines = (): string =>
  `<div class="tpl is-big" data-lead>
    <div>${symbols(P, "line")}</div>
    <div>${code("s:1", "  ")}${symbols(SPAN, "line")}${code("s:2", " ")}${symbols(TEXT, "line")}</div>
    <div>${code("s:3", "  | ")}${symbols(USER_, "line")}${symbols(HOLE, "line")}</div>
  </div>`;
const lines2 = (): string =>
  `<div class="tpl is-big" data-lead>
    <div>${symbols(P2, "line")}</div>
    <div>${code("z:1", "  ")}${symbols(SPAN2, "line")}${code("z:2", " ")}${symbols(TEXT2, "line")}</div>
    <div>${code("z:3", "  ")}${symbols(IF, "line")}${code("z:4", " ")}${symbols(TEST, "line")}</div>
    <div>${code("z:5", "    ")}${symbols(USER2, "line")}</div>
    <div>${code("z:6", "  ")}${symbols(PRODUCT, "line")}</div>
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
      kind: "hole",
      html: `${symbols(USER_, "board")}${symbols(HOLE, "board")}`,
    },
  ],
});

/** The way from the root to a text: `lit` steps of it are done. */
const way = (text: string, lit: number, d = 0): string => {
  const stop = (key: string, html: string, n: number): string =>
    box(
      `way:${key}`,
      `stop${lit >= n ? " is-lit" : ""}`,
      word(`way:${key}:v`, html, "", d + n * 350),
      d + n * 350,
    );
  const step = (n: number, i: number): string =>
    `<div class="step-to">${word(`way:n:${n}`, String(i), "c-place mark", d + n * 350 - 150)}${arrow(`way:a:${n}`, "", d + n * 350 - 150)}</div>`;
  return `<div class="way">${stop("root", "root", 0)}${step(1, 0)}${stop("p", "&lt;p&gt;", 1)}${step(2, 1)}${stop("text", esc(text), 2)}</div>`;
};

const ann = { name: "Ann" };
const bob = { name: "Bob" };
const userThings = (s: State): Thing[] =>
  thingsIn(USER_PLACES.view.render(s), () => "user");
/** The last text is the product, one in front of it the user. */
const showThings = (notes: Note[]): Thing[] => {
  const p = notes[0];
  const last = p.t === "el" ? p.children.length - 1 : 0;
  return thingsIn(notes, (_, i) => (i === last ? "product" : "user"));
};

/** An order, already as text. */
const orderText = (text: string, key: string, d: number): string =>
  box(
    key,
    "patch",
    word(`${key}:${text.replace(/"/g, "")}`, esc(text), "", d),
    d - 100,
  );
const order = (o: unknown, key = "order", d = 300): string =>
  orderText(literal(o), key, d);
const data = (field: string, from: unknown, to: unknown): string =>
  `<div class="data">${word(`d:${field}:${from}`, `${field}: ${esc(literal(from))}`, "soft")}${word(`d:to:${field}:${to}`, "→", "soft", 150)}${word(`d:${field}:to:${to}`, esc(literal(to)), "c-hole", 250)}</div>`;

/* ------------------------------------------------------------ the live pages */

const snapshot = (state: State, things: Thing[], html: string): Snapshot => ({
  state,
  mounted: true,
  things,
  html,
  patches: "[]",
  fresh: [],
});
const last = (s: Snapshot): string =>
  box(
    "patch",
    "patch",
    word(
      `patches:${s.patches.replace(/"/g, "")}`,
      `patches: ${esc(s.patches)}`,
    ),
  );
const NAMES: [string, unknown][] = [
  ["Ann", "Ann"],
  ["Bob", "Bob"],
  ["Mia", "Mia"],
];

export const PLACE_LIVE: Exhibit = {
  first: ann,
  page: { kind: "place", view: USER_PLACES.view },
  draw: (s) => `<div class="live is-memory" data-memory="place">
    <div class="choices">${choice(s, "name", NAMES)}</div>
    <div class="page slot"></div>
    ${memory(s.things, { by: "place", fresh: s.fresh })}
    ${htmlLine(s)}
    ${last(s)}
  </div>`,
};

export const PLACE_IF_LIVE: Exhibit = {
  first: SHOW_STATE,
  page: { kind: "place", view: SHOW_PLACES.view },
  draw: (s) => `<div class="live is-memory" data-memory="place-if">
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
    ${memory(s.things, { by: "place", fresh: s.fresh })}
    ${htmlLine(s)}
    ${last(s)}
  </div>`,
};

export const DUEL: Exhibit = {
  first: ann,
  page: { kind: "duel", id: USER.view, place: USER_PLACES.view },
  draw: (s, other = s) => {
    const side = (
      key: string,
      title: string,
      x: Snapshot,
      by: "id" | "place",
    ) =>
      `<section>${word(`${key}title`, title, "label")}${memory(x.things, { by, name: key, fresh: x.fresh })}${orderText(`patches: ${x.patches}`, `${key}order`, 150)}</section>`;
    return `<div class="live is-memory is-duel" data-memory="duel">
      <div class="choices">${choice(s, "name", NAMES)}<div class="choice"><button type="button" class="t" data-t="stranger" data-act="stranger" aria-pressed="${s.stranger === true}">${s.stranger ? "The stranger goes" : "A stranger comes"}</button></div></div>
      <div class="two">${side("a:", "by id", s, "id")}${side("b:", "by place", other, "place")}</div>
    </div>`;
  },
};

/* -------------------------------------------------------------------- beats */

const { deck, chapter, beat } = deckOf("place", "Updates without ids");

chapter("Idea");
beat("", "", lines());
beat(
  "No names, only places.",
  "An id is a name tag on a text. But we can also say where the text stands: <b>in <code>&lt;p&gt;</code>, the second one</b>. Then nobody needs a name tag. Pavlus now compiles positions for this template. This example also explores removing branch markers.",
  memory(userThings(ann), { by: "place", on: ["1"] }),
);

chapter("Count");
beat(
  "The compiler knows all the places.",
  "It goes through the children of a box from top to bottom and counts them, from 0. In p the span stands at 0 and our text at 1. It needs only the template for this, no page.",
  stack(
    tree(boxes(), {
      says: {
        0: "place 0 in the root",
        1: "place 0 in p",
        2: "place 0 in span",
        3: 'place <b class="c-place">1</b> in p',
      },
      later: [0, 1, 2, 3],
      on: [3],
    }),
    listing(COUNTING, { 2: "", 3: '<b class="v">1</b>' }),
  ),
);
beat(
  "A place is a way.",
  "Start at the root. Go to child 0, that is <code>&lt;p&gt;</code>. From there go to child 1, that is our text. We write the way like this: <b class='c-place'>[0, 1]</b>.",
  stack(way("User Ann", 2), word("way:is", "at: [0, 1]", "c-place mark", 1100)),
);

chapter("Code");
beat(
  "render: a picture of the template.",
  "The compiler makes two functions. The first one gives back notes about what to build. There is no id in it, and nothing to glue together.",
  program("plrender", PLACE_RENDER, RUNS, { 6: "" }),
);
beat(
  "diff: one question, one order.",
  "The second function is the update. Only <code>name</code> can change, so there is one question. The way <b class='c-place'>[0, 1]</b> is fixed in the code. The text is put together only if it is needed.",
  program("pldiff", PLACE_DIFF, RUNS, { 2: "", 3: "" }),
);
const bobOrder = USER_PLACES.view.diff(ann, bob);
beat(
  "Run it: Ann goes, Bob comes.",
  "<code>diff</code> gets the old and the new data, compares one field and gives back a list with one order. The order says everything: what to do, where, and with which text.",
  stack(
    `<div class="change-of">${data("name", "Ann", "Bob")}</div>`,
    program("pldiff", PLACE_DIFF, RUNS, {
      2: `<b class="v">"Ann" !== "Bob"</b> ${yes}`,
      3: "",
      4: '<b class="v">"User Bob"</b>',
    }),
    order(bobOrder, "order", 1200),
  ),
);

chapter("Page");
beat(
  "Walk to the text and change it.",
  "The page side is only a few lines long. It takes the way from the order, goes from child to child, and gives the last one new letters.",
  stack(
    order(bobOrder[0]),
    way("User Bob", 2, 300),
    listing(WALK, {
      0: "",
      1: '<b class="v">0, then 1</b>',
      3: '<b class="v">"User Bob"</b>',
    }),
  ),
);
beat(
  "Nothing is remembered.",
  "There is no notebook between two updates. The page itself knows who stands where. This is a real page, updated by the function you have just seen.",
  PLACE_LIVE.draw(
    snapshot(ann, userThings(ann), "<p><span>Text</span>User Ann</p>"),
  ),
);

chapter("If");
const hidden = SHOW_STATE;
const shown = { ...hidden, isShow: true };
beat(
  "Now with an if.",
  "The user name comes and goes, and the product moves with it. Can we still know all the places before there is a page?",
  lines2(),
);
const story = (
  i: number,
  was: string,
  is: string,
  name: string,
  what: string,
): string =>
  `<section class="${name}">${word(`st:${i}`, `${was} → ${is}`, "label", i * 350)}${word(`st:${i}:n`, name, "kind", i * 350 + 80)}${word(`st:${i}:w`, what, "says", i * 350 + 160)}</section>`;
beat(
  "An if has only four stories.",
  "Yes or no before, yes or no after: that makes four. The compiler writes the code for each story. At run time it asks <code>isShow</code> before and after, and then it knows which story it is in.",
  `<div class="stories">${story(0, "yes", "yes", "stays", "Look inside: has userName changed?")}${story(1, "yes", "no", "goes", "Take it away. Ask nothing inside.")}${story(2, "no", "yes", "comes", "Make it new. Compare nothing.")}${story(3, "no", "no", "stays away", "Nothing to do. Nothing inside to ask.")}</div>`,
);
const gone = { ...hidden, userName: "Bob" };
const seen = [...new Set(looks(shown, gone, SHOW_PLACES.view.diff))];
beat(
  "It goes away? Then ask nothing inside.",
  "The user name has changed as well, but that is no longer interesting. The text goes away, so the function never looks at <code>userName</code>.",
  stack(
    `<div class="change-of">${data("isShow", true, false)}${data("userName", "Ann", "Bob")}</div>`,
    program("plstories", PLACE_STORIES, RUNS2, {
      0: yes,
      1: '<b class="no">no</b>',
      7: "",
    }),
    `<div class="looked">${word("looked:label", "what diff has looked at", "label", 900)}<div>${["isShow", "userName", "productName"].map((f, i) => word(`looked:${f}`, f, seen.some((x) => x.endsWith(`.${f}`)) ? "is-seen" : "is-never", 1000 + i * 150)).join("")}</div></div>`,
  ),
);
beat(
  "Tea stands at 1 or at 2.",
  "Without the user it stands at 1, with the user at 2. The compiler knows both numbers and writes both down. At run time <code>isShow</code> picks one.",
  stack(
    `<div class="answers">${[hidden, shown]
      .map(
        (s, i) =>
          `<section>${word(`an:${i}`, `isShow: ${s.isShow}`, "label", i * 350)}${memory(showThings(SHOW_PLACES.view.render(s)), { by: "place", name: `${i}:`, on: [String(i + 1)] })}</section>`,
      )
      .join("")}</div>`,
    program("plafter", PLACE_AFTER, RUNS2, { 2: "" }),
  ),
);
const milk = { ...shown, productName: "Milk" };
const both = SHOW_PLACES.view.diff(hidden, milk);
const start = SHOW_PLACES.view.render(hidden);
const steps = [start, carryOut(start, both.slice(0, 1)), carryOut(start, both)];
beat(
  "Why do we count in the new data?",
  "The orders are carried out from left to right. When it is the turn of Tea, everything on its left is new already. So its place is 2, counted in <code>next</code>. What is taken away is still old and is counted in <code>prev</code>.",
  `<div class="film">${steps
    .map(
      (notes, i) =>
        `<section>${i === 0 ? orderText("before", "film:0", 0) : order(both[i - 1], `film:${i}`, i * 700)}${memory(showThings(notes), { by: "place", name: `f${i}:`, on: i === 0 ? [] : [String(both[i - 1].at[1])] })}</section>`,
    )
    .join("")}</div>`,
);
/** How often the two functions look at the data, for each change. */
const today = plainView(SHOW);
export const LOOKS = (
  [
    ["isShow: yes → no", shown, hidden],
    ["isShow: no → yes", hidden, shown],
    ["userName, shown", shown, { ...shown, userName: "Bob" }],
    ["userName, hidden", hidden, { ...hidden, userName: "Bob" }],
    ["productName, hidden user", hidden, { ...hidden, productName: "Milk" }],
  ] as const
).map(([what, prev, next]) => ({
  what,
  today: looks(prev, next, today.diff).length,
  stories: looks(prev, next, SHOW_PLACES.view.diff).length,
}));
const most = Math.max(...LOOKS.map((l) => l.today));
beat(
  "Fewer looks at the data.",
  "We counted how often each function reads a field. Today’s <code>diff</code> asks the same question on several levels. The stories ask it once. This would also work with ids: it comes from the stories, not from the places.",
  `<div class="looks">${LOOKS.map(
    (l, r) =>
      `<section>${word(`lk:${r}`, l.what, "says", r * 150)}<div>${[
        ["today", l.today],
        ["stories", l.stories],
      ]
        .map(
          ([name, n], k) =>
            `<div class="bar is-${name}">${box(`lk:${r}:${k}`, "fill", "", r * 150 + k * 100).replace('class="k', `style="--w:${(Number(n) / most).toFixed(3)}" class="k`)}${word(`lk:${r}:${k}:n`, `${n}${r === 0 ? ` <small>${name === "today" ? "today" : "with stories"}</small>` : ""}`, "", r * 150 + k * 100)}</div>`,
        )
        .join("")}</div></section>`,
  ).join("")}</div>`,
);
beat(
  "Change the data yourself.",
  "No notebook, and no flags in the HTML. Watch how the place of the product moves, and read the orders.",
  PLACE_IF_LIVE.draw(
    snapshot(
      hidden,
      showThings(SHOW_PLACES.view.render(hidden)),
      "<p><span>text</span>Tea</p>",
    ),
  ),
);

chapter("Danger");
beat(
  "What if a stranger comes in?",
  "A translator or another browser extension may put its own thing into our <code>&lt;p&gt;</code>. Then all the places behind it are wrong. Let the stranger come, and then change the name on both pages.",
  DUEL.draw(
    snapshot(ann, thingsOf(USER.view, ann), ""),
    snapshot(ann, userThings(ann), ""),
  ),
);

chapter("All");
const rows: [string, string, string][] = [
  [
    "an order says",
    'id: <b class="c-id">"3"</b>',
    'at: <b class="c-place">[0, 1]</b>',
  ],
  ["kept in memory", "one line for each id", "<b>nothing</b>"],
  ["extra nodes for an if", "two comments", "<b>none</b>"],
  ["node identity", "unique ID per scope", "path from the mount"],
  ["a stranger in the page", "<b>still right</b>", "changes the wrong node"],
  ["keyed lists", "<b>work</b>", "move a range by position"],
  [
    "a child edits its text",
    "<b>works</b>",
    "its parent offsets the path",
  ],
];
beat(
  "Names or places?",
  "A key matches a row across two states. Its position tells the browser which nodes to move. Try <a href='./keys/index.html'>Nested rows</a> to follow a child’s text update.",
  `<div class="all"><table class="sum is-ids is-versus"><thead><tr>${["", "ID lookup model", "Position model"].map((h, i) => `<th class="s${i}">${h ? word(`h:${i}`, h, "label") : ""}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      (cells, r) =>
        `<tr>${cells.map((c, i) => `<td class="s${i}">${word(`c:${r}:${i}`, c, "", 100 + r * 130)}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>${more(1400)}</div>`,
);

export const PLACE_DECK = deck;
