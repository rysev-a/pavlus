/**
 * The first deck: one line of a template on its way to a function, symbol by
 * symbol.
 */
import type { Token } from "../../../../framework/client/src/template/expr.ts";
import {
  arrow,
  box,
  card,
  castOf,
  code,
  deckOf,
  esc,
  inside,
  keep,
  listing,
  more,
  no,
  plain,
  value,
  word,
  yes,
} from "./deck.ts";
import {
  HOLE,
  LONGER,
  LONGER_TOKENS,
  NAME,
  READ_TAG,
  READ_TEXT,
  READ_TOKEN,
  SOURCE,
  TAG,
  TEXT,
  TOKENS,
  WRITE_TEXT,
} from "./hello.ts";

/** The colour of a symbol: the kind of chunk it ends up in. */
const kind = (i: number): string =>
  inside(i, TAG)
    ? "c-tag"
    : inside(i, TEXT)
      ? "c-text"
      : inside(i, HOLE)
        ? "c-hole"
        : "";

const { symbol, symbols, program } = castOf(SOURCE, kind);
const RUNS = { tag: TAG, text: TEXT, name: NAME };

/* ------------------------------------------------------- the row of symbols */

interface Row {
  /** Symbols that have found their chunk. */
  read?: number;
  /** The frame that reads. */
  head?: readonly [number, number];
  /** Numbers under the symbols. */
  numbers?: boolean;
  /** Only passed over: coloured one after another. */
  sweep?: readonly [number, number];
}

/** Where a symbol stands: in one row, or on a phone in rows of eight. */
const PHONE = 8;
const place = (from: number, to = from + 1): string =>
  `--col:${from + 1};--w:${to - from};--pc:${(from % PHONE) + 1};--pr:${Math.floor(from / PHONE) + 1}`;

function row({ read = 0, head, numbers, sweep }: Row = {}): string {
  let out = "";
  for (let i = 0; i < SOURCE.length; i++) {
    const done = i < read;
    const swept = sweep !== undefined && inside(i, sweep);
    const d = swept ? (i - sweep[0]) * 130 : 0;
    const cls = done || swept ? kind(i) : "";
    out += `<div class="tile k ${cls}${done ? " is-read" : ""}${swept ? " is-swept" : ""}" data-k="tile:${i}"${d ? ` data-d="${d}"` : ""} style="${place(i)}">${symbol(i, "row", cls, d)}${numbers ? word(`no:${i}`, String(i), "no", 300 + i * 40) : ""}</div>`;
  }
  if (head)
    out += `<div class="head k" data-k="head" style="${place(head[0], head[1])}"></div>`;
  return `<div class="row">${out}</div>`;
}

/* ------------------------------------------------------------------- chunks */

interface Trays {
  /** What `lit` holds: the text up to this symbol. */
  basket?: number;
  shelf: ("tag" | "text" | "hole")[];
  d?: number;
}

const CHUNK = {
  tag: () => symbols(TAG, "shelf"),
  text: () => symbols(TEXT, "shelf"),
  hole: () => symbols(HOLE, "shelf"),
};

function trays({ basket, shelf, d = 0 }: Trays): string {
  const letters =
    basket === undefined
      ? ""
      : symbols([TEXT[0], basket], "basket", undefined, d);
  const basketHtml =
    basket === undefined
      ? `<section class="later" aria-hidden="true"><span class="label">basket</span><div class="basket"></div></section>`
      : `<section>${word("basket", "basket <code>lit</code>", "label")}${box("basket", "basket", letters)}</section>`;
  return `<div class="trays">
    ${basketHtml}
    <section>${word("shelf", "chunks", "label")}${box("shelf", "shelf", shelf.map((s) => box(`chunk:${s}`, `chunk c-${s}`, CHUNK[s](), 120)).join(""))}</section>
  </div>`;
}

const walk = (r: Row, side: string, tray: Trays): string =>
  `<div class="walk">${row(r)}<div class="below">${trays(tray)}${side}</div></div>`;

/** The pattern of a tag, piece by piece. */
const pattern = (on: number, answer: string): string => {
  const pieces = [
    ["^", "from the start"],
    ["[A-Za-z]", "one letter"],
    ["[\\w-]*", "then more of them, if there are any"],
  ];
  return `<div class="pattern">${pieces
    .map(
      ([p, says], i) =>
        `<div class="${i === on ? "is-on" : ""}">${word(`re:${i}`, esc(p), "re")}${word(`re:says:${i}`, says, "says")}${i === on ? word(`re:${i}:${plain(answer)}`, answer, "found", 350) : ""}</div>`,
    )
    .join("")}</div>`;
};

/* ------------------------------------------------------------------- tokens */

const TOKEN_KIND: Record<Token["t"], string> = {
  id: "a name",
  p: "punctuation",
  num: "a number",
  str: "a string",
  eof: "the end",
};

/** The fields of a token as the tokenizer makes them. */
const token = (tok: Token, key: string, letters: string, d = 0): string => {
  const v =
    tok.t === "eof"
      ? code(`${key}:empty`, '""', d)
      : `${code(`${key}:q1`, '"', d)}${letters}${code(`${key}:q2`, '"', d)}`;
  const field = (name: string, html: string, says: string): string =>
    `<dt>${code(`${key}:${name}`, `${name}: `, d)}${html}</dt><dd>${word(`${key}:${name}:says`, says, "says", d + 150)}</dd>`;
  return box(
    key,
    `token ${tok.t === "eof" ? "c-end" : "c-hole"}`,
    `<dl>${field("t", word(`${key}:t:v`, `"${tok.t}"`, "ink", d), TOKEN_KIND[tok.t])}${field("v", v, tok.t === "eof" ? "nothing in it" : tok.t === "p" ? "the sign" : "the word")}${field("pos", word(`${key}:pos:v`, String(tok.pos), "ink", d), tok.t === "eof" ? "after the last symbol" : `starts at ${tok.pos}`)}</dl>`,
    d,
  );
};

/** The blank without its brackets, symbol by symbol. */
const blank = (head: readonly [number, number] | null): string => {
  let out = "";
  for (let i = NAME[0]; i < NAME[1]; i++)
    out += `<div class="tile k c-hole" data-k="tile:${i}" style="${place(i - NAME[0])}">${symbol(i, "blank")}${word(`bno:${i}`, String(i - NAME[0]), "no", 200)}</div>`;
  if (head)
    out += `<div class="head k" data-k="head" style="${place(head[0], head[1])}"></div>`;
  return `<div class="row big" style="--n:${NAME[1] - NAME[0]}">${out}</div>`;
};

const QUESTIONS = ["a gap?", "a digit?", "a quote?", "a letter?"];
const questions = (): string =>
  `<ol class="questions">${QUESTIONS.map((q, i) => {
    const hit = i === QUESTIONS.length - 1;
    const d = 250 + i * 420;
    return `<li class="${hit ? "is-on" : ""}" style="--d:${d}">${word(`q:${i}`, `Is it ${q}`, "ask", d)}${word(`q:${i}:code`, keep(READ_TOKEN.lines[i]), "src", d)}${word(`q:${i}:a`, hit ? yes : no, "found", d + 220)}</li>`;
  }).join("")}</ol>`;

/* --------------------------------------------------------------------- data */

/** `{ k: "id", name: "name" }`, the note that stands for the blank. */
const note = (at: string, d = 0): string =>
  `${code(`${at}:n1`, '{ k: "id", name: "', d)}${symbols(NAME, at, undefined, d)}${code(`${at}:n2`, '" }', d)}`;

const quoted = (at: string, d = 0): string =>
  `${code(`${at}:q1`, '"', d)}${symbols(TEXT, at, undefined, d)}${code(`${at}:q2`, '"', d)}`;

const nested = (text: boolean): string =>
  box(
    "element",
    text ? "node c-tag" : "node c-tag is-small",
    `${word("element:type", "element", "type")}
     <div class="field">${word("f:tag", "tag", "label")}${box("v:tag", "value c-tag", `${code("v:tag:1", '"')}${symbols(TAG, "data")}${code("v:tag:2", '"')}`)}</div>
     <div class="field">${word("f:children", "children", "label")}${
       text
         ? box(
             "text",
             "node c-text",
             `${word("text:type", "text", "type")}<div class="field">${word("f:parts", "parts", "label")}${box("v:text", "value c-text", quoted("data"), 200)}${box("v:hole", "value c-hole", note("data"), 350)}</div>`,
           )
         : word("none", "none yet", "says")
     }</div>`,
  );

/* ----------------------------------------------------------------- function */

const pieces = (on: number): string =>
  `<div class="pieces">${box("v:text", `value c-text${on === 0 ? " is-on" : ""}`, quoted("data"))}${box("v:hole", `value c-hole${on === 1 ? " is-on" : ""}`, note("data"))}</div>`;

const writing = (step: number, on: Record<number, string>): string =>
  `<div class="writing">${pieces(step)}<div class="result">${
    step >= 0 ? quoted("code", 350) : ""
  }${step >= 2 ? code("plus", " + ") : step === 1 ? code("apart", "   ") : ""}${
    step >= 1
      ? `${code("to:1", "toText(state.", 250)}${symbols(NAME, "code", undefined, 350)}${code("to:2", ")", 250)}`
      : ""
  }</div>${listing(WRITE_TEXT, on, { cls: "small" })}</div>`;

/** The object the parser returns, without its empty fields and positions. */
export const AST = [
  "{",
  '  type: "element",',
  '  tag: "«tag»",',
  "  children: [{",
  '    type: "text",',
  "    parts: [",
  '      "«text»",',
  '      { k: "id", name: "«name»" },',
  "    ],",
  "  }],",
  "}",
];

export const RENDER = [
  "function render(state, …) {",
  "  const nodes = [];",
  "  const pChildren = [];",
  "  pChildren.push({",
  '    t: "text", …,',
  '    text: "«text»" + toText(state.«name»)',
  "  });",
  "  nodes.push({",
  '    t: "el",',
  '    tag: "«tag»", …,',
  "    children: pChildren,",
  "  });",
  "  return nodes;",
  "}",
];

export const DIFF = [
  "function diff(prev, next, …) {",
  "  const patches = [];",
  "  if (prev === next) return patches;",
  "  if (prev.«name» !== next.«name») {",
  '    const prevText = "«text»" + toText(prev.«name»);',
  '    const nextText = "«text»" + toText(next.«name»);',
  "    if (prevText !== nextText)",
  '      patches.push({ op: "text", …,',
  "        text: nextText });",
  "  }",
  "  return patches;",
  "}",
];

/* ------------------------------------------------------------------ machine */

const hello = (at: string): string => symbols(TEXT, at, "ink");

/** The idea: what the function will do. */
const idea = (): string =>
  `<div class="machine">
    <div class="line">${symbols([0, SOURCE.length], "line")}</div>
    ${arrow("down", "down")}
    <div class="flow">${box("in", "value c-hole", word("in:v", "Ann"), 200)}${arrow("a1")}${box("fn", "fn", word("what", "?"), 300)}${arrow("a2")}${card("page", word("out", "Hello, Ann", "", 500), 400)}</div>
  </div>`;

/** The function at work; `frontend/slides.ts` runs it. */
const tryIt = (): string =>
  `<div class="machine is-real">
    ${box("in", "value c-hole", `<input id="try-name" class="t" data-t="in:v" value="Ann" maxlength="12" autocomplete="off" spellcheck="false" aria-label="Name">`, 200)}
    ${arrow("down", "down")}
    ${box("fn", "fn", `<div class="result">${quoted("code")}${code("plus", " + ")}${code("to:1", "toText(state.")}${symbols(NAME, "code")}${code("to:2", ")")}</div>`, 300)}
    ${arrow("down2", "down")}
    ${card("page", `<span class="t" data-t="out" data-d="300" id="try-page">Hello, Ann</span>`, 400)}
  </div>`;

const change = (): string =>
  `<div class="change">${card("page", `${hello("page")}${word("who:1", "Ann", "c-hole")}`)}${arrow("a2")}${card("page:2", `${hello("page:2")}${word("who:2", "Bob", "c-hole new", 350)}`, 200)}</div>`;

const reads = (): string =>
  `<div class="reads">
    <div class="pieces">
      <div>${box("v:text", "value c-text", quoted("data"))}${word("r:1", "reads nothing", "says", 300)}</div>
      <div>${box("v:hole", "value c-hole is-on", note("data"))}${word("r:2", "reads <b>name</b>", "says", 600)}</div>
    </div>
    <div class="result">${code("if:1", "if (prev.", 800)}${symbols(NAME, "guard:1", undefined, 900)}${code("if:2", " !== next.", 800)}${symbols(NAME, "guard:2", undefined, 900)}${code("if:3", ") …", 800)}</div>
  </div>`;

const live = (): string =>
  `<div class="live">
    <div class="names" role="group" aria-label="New name">${["Ann", "Bob", "Mia"].map((n, i) => `<button type="button" class="t" data-t="name:${n}" data-d="${i * 80}" data-name="${n}" aria-pressed="${n === "Ann"}">${n}</button>`).join("")}</div>
    ${arrow("down", "down")}
    ${box("patch", "patch", `<span class="t" data-t="patch:v" data-d="300" id="live-patch">patches: []</span>`)}
    ${arrow("down2", "down")}
    ${card("page", `${hello("page")}<span class="t c-hole" data-t="who:1" id="live-name">Ann</span>`)}
  </div>`;

/* ---------------------------------------------------------------------- all */

const all = (): string => {
  const rows: [string, string, string, string][] = [
    ["string", symbols(TAG, "s"), symbols(TEXT, "s"), symbols(HOLE, "s")],
    [
      "chunks",
      box("all:tag", "chunk c-tag", symbols(TAG, "c")),
      box("all:text", "chunk c-text", symbols(TEXT, "c")),
      box("all:hole", "chunk c-hole", symbols(HOLE, "c")),
    ],
    [
      "tokens",
      "",
      "",
      `${box("all:id", "chunk c-hole", symbols(NAME, "t"))}${box("all:eof", "chunk c-end", word("all:end", "end", "soft"))}`,
    ],
    [
      "data",
      `${code("z:1", 'tag: "')}${symbols(TAG, "d")}${code("z:2", '"')}`,
      quoted("d"),
      note("d"),
    ],
    [
      "function",
      `${code("z:3", 'tag: "')}${symbols(TAG, "f")}${code("z:4", '"')}`,
      `${quoted("f")}${code("z:5", " +")}`,
      `${code("z:6", "toText(state.")}${symbols(NAME, "f")}${code("z:7", ")")}`,
    ],
    [
      "page",
      word("z:8", "&lt;p&gt;", "soft"),
      hello("p"),
      word("z:9", "Ann", "c-hole"),
    ],
  ];
  return `<div class="all"><div class="grid">${rows
    .map(
      ([name, a, b, c], i) =>
        `<div class="name">${word(`all:${name}`, name, "label", i * 160)}</div><div>${a}</div><div>${b}</div><div>${c}</div>`,
    )
    .join("")}</div>${more(900)}</div>`;
};

/* -------------------------------------------------------------------- beats */

const { deck, chapter, beat } = deckOf("", "p Hello, {name}");

chapter("String");
beat(
  "",
  "",
  `<div class="only">${symbols([0, SOURCE.length], "line", "ink")}</div>`,
);
beat(
  "We want to turn this line into a function.",
  "A function is a machine. A name goes in, and the right words come out. How do we build the machine from the line?",
  idea(),
);

chapter("Symbols");
beat(
  `The computer sees ${SOURCE.length} symbols.`,
  "It does not see words yet. A letter is a symbol, a comma is a symbol, and an empty gap is a symbol too. They are counted from 0.",
  `<div class="walk">${row({ numbers: true })}</div>`,
);

chapter("Chunks");
const p = TAG[0];
beat(
  "Does the line start with a word?",
  "The parser asks with a pattern. The first symbol is <b>p</b>, and that is a letter. Good so far.",
  walk(
    { head: [p, p + 1] },
    `<div class="side">${pattern(1, yes)}${listing(READ_TAG, { 0: "" })}</div>`,
    { shelf: [] },
  ),
);
beat(
  "The next symbol is a gap. Stop.",
  "A gap is not a letter, so the word is over. The pattern has found <b>p</b>.",
  walk(
    { head: [TAG[1], TAG[1] + 1] },
    `<div class="side">${pattern(2, no)}${listing(READ_TAG, { 0: value("p") })}</div>`,
    { shelf: [] },
  ),
);
beat(
  "Our first chunk: p.",
  "It is the <b class='c-tag'>tag</b>. It says what to draw on the page: a paragraph.",
  walk(
    { head: [TAG[1], TAG[1] + 1], read: TAG[1] },
    `<div class="side">${listing(READ_TAG, { 1: value("p") })}</div>`,
    { shelf: ["tag"] },
  ),
);
beat(
  "Jump over the gap.",
  "It only kept the tag and the text apart. Nobody needs it any more.",
  walk(
    { head: [TEXT[0], TEXT[0] + 1], read: TEXT[0] },
    `<div class="side">${listing(READ_TAG, { 3: value(SOURCE.slice(TEXT[0])) })}</div>`,
    { shelf: ["tag"] },
  ),
);
for (let i = TEXT[0]; i < TEXT[1]; i++) {
  const c = SOURCE[i];
  const first = i === TEXT[0];
  const last = i === TEXT[1] - 1;
  beat(
    first
      ? "Now one symbol at a time."
      : last
        ? "This gap is kept."
        : `Is it a {? No. Into the basket.`,
    first
      ? "There is one question for each symbol. Is it a <code>{</code>? <b>H</b> is not, so it goes into the basket."
      : last
        ? "It stands inside the text, between the comma and the name. On the page we want to see it."
        : `<b>${c}</b> goes to the others. The basket holds <code>"${SOURCE.slice(TEXT[0], i + 1)}"</code>.`,
    walk(
      { head: [i, i + 1], read: i + 1 },
      listing(READ_TEXT, {
        1: value(c),
        2: no,
        9: value(SOURCE.slice(TEXT[0], i + 1)),
      }),
      { shelf: ["tag"], basket: i + 1, d: 600 },
    ),
    last
      ? undefined
      : first
        ? 1900
        : Math.max(1150, 1700 - (i - TEXT[0]) * 150),
  );
}
const open = HOLE[0];
beat(
  "Stop! This one is a {.",
  "It opens a blank, a place that is filled in later. So the rule changes.",
  walk(
    { head: [open, open + 1], read: open },
    listing(READ_TEXT, { 1: value("{"), 2: yes }),
    { shelf: ["tag"], basket: TEXT[1] },
  ),
);
beat(
  "Run to the } that closes it.",
  "The parser runs over <b>n</b>, <b>a</b>, <b>m</b>, <b>e</b> and stops at the closing bracket.",
  walk(
    { head: HOLE, read: open, sweep: HOLE },
    listing(READ_TEXT, { 3: '<b class="v">at }</b>' }),
    { shelf: ["tag"], basket: TEXT[1] },
  ),
);
beat(
  "Empty the basket: the second chunk.",
  "It is the <b class='c-text'>text</b>. It will always be the same. The basket is empty again.",
  walk(
    { head: HOLE, read: open, sweep: HOLE },
    listing(READ_TEXT, { 4: value("Hello, "), 5: value("") }),
    { shelf: ["tag", "text"], basket: TEXT[0] },
  ),
);
beat(
  "Brackets and word: the third chunk.",
  "It is the <b class='c-hole'>blank</b>. The word between the brackets goes to a second helper, <code>parseExpr</code>. We look at it next.",
  walk(
    { head: HOLE, read: SOURCE.length },
    listing(READ_TEXT, {
      6: "",
      7: value("name"),
      8: '<b class="v">at }</b>',
    }),
    { shelf: ["tag", "text", "hole"], basket: TEXT[0] },
  ),
);
const trio = (cls = ""): string =>
  `<div class="trio ${cls}">${(
    [
      ["tag", "tag", "what to draw"],
      ["text", "text", "always the same"],
      ["hole", "blank", "filled in later"],
    ] as const
  )
    .map(
      ([id, name, says], i) =>
        `<div>${box(`chunk:${id}`, `chunk c-${id}`, CHUNK[id]())}${word(`trio:${id}`, name, `kind c-${id}`, 250 + i * 250)}${word(`trio:${id}:says`, says, "says", 350 + i * 250)}</div>`,
    )
    .join("")}</div>`;
beat(
  `${SOURCE.length} symbols became 3 chunks.`,
  "A chunk is a few symbols that belong together. Each kind has its own colour, and it keeps that colour to the end.",
  trio(),
);

chapter("Tokens");
beat(
  "Two chunks are ready. One is not.",
  "The tag and the text are used as they are. The blank has something inside, so we open it.",
  trio("is-third"),
);
beat(
  "Take the brackets off.",
  "They only said “here is a blank”. What is left is a word of 4 symbols, counted from 0 again.",
  `<div class="open">${blank(null)}</div>`,
);
beat(
  "What does the word start with?",
  "The tokenizer looks at the first symbol and asks its questions in this order. The first “yes” wins.",
  `<div class="open">${blank([0, 1])}${questions()}</div>`,
);
beat(
  "A letter starts a name. Take all of it.",
  "This pattern takes letters, digits, <code>_</code> and <code>$</code> for as long as they come.",
  `<div class="open">${blank([0, NAME[1] - NAME[0]])}${listing(READ_TOKEN, { 4: value("name") }, { from: 4 })}</div>`,
);
beat(
  "Put it in a box with labels. This is a token.",
  "Now the computer knows three things: what it is, the word itself, and where it starts.",
  `<div class="tokens">${token(TOKENS[0], "tok:0", symbols(NAME, "token"), 100)}</div>`,
);
beat(
  "Nothing is left, so add a stop sign.",
  "<code>eof</code> is the last token of every blank. It tells the next helper: the end, do not read further.",
  `<div class="tokens">${token(TOKENS[0], "tok:0", symbols(NAME, "token"), 0)}${token(TOKENS[1], "tok:1", "", 200)}</div>`,
);
beat(
  "A longer blank gives more tokens.",
  `Just to compare: <code>{${LONGER}}</code> would give ${LONGER_TOKENS.length}. The dot is a token too. Here <code>"p"</code> means punctuation and has nothing to do with our tag.`,
  `<div class="tokens is-many">${LONGER_TOKENS.map((tok, i) => {
    const mine = tok.v === "name";
    return token(
      tok,
      mine ? "tok:0" : tok.t === "eof" ? "tok:1" : `more:${i}`,
      mine
        ? symbols(NAME, "token")
        : word(`more:${i}:word`, esc(String(tok.v)), "c-hole", 300),
      mine ? 0 : 200 + i * 150,
    );
  }).join("")}</div>`,
);

chapter("Data");
beat(
  "The token becomes a note.",
  "The note says: <b>when you get here, take <code>name</code></b>. The kind <code>id</code> means “a thing with this name”. The stop sign has done its job.",
  `<div class="note">${box("v:hole", "value c-hole", note("data"), 100)}</div>`,
);
beat(
  "Now pack the chunks. First a box for p.",
  "The box is an <b class='c-tag'>element</b>. It has a place for the tag, and a place for what will be inside.",
  nested(false),
);
beat(
  "The text goes into a box inside it.",
  "Its <code>parts</code> stand in the same order as in the line: first the words, then the note.",
  nested(true),
);
beat(
  "The string is data now.",
  "These are the same boxes, as the parser really writes them. Programmers call this a syntax tree. The empty fields are left out here.",
  program("ast", AST, RUNS),
);

chapter("Function");
beat(
  "Now we write code. Take the first part.",
  "It is plain text, so it goes into the code as it is, in quotes.",
  writing(0, { 1: yes, 2: value("Hello, ") }),
);
beat(
  "The second part is a note.",
  "“Take <code>name</code>” becomes <code>state.name</code>. <code>toText</code> turns any value into text, and an empty value into nothing.",
  writing(1, { 1: no, 3: '<b class="v">toText(state.name)</b>' }),
);
beat(
  "Put a + between them.",
  "Text and text make one longer text. This little piece of code is the heart of the function.",
  writing(2, { 5: "" }),
);
beat(
  "Wrap it in a function. Done!",
  "Find the colours: the <b class='c-tag'>tag</b>, the <b class='c-text'>text</b> and the <b class='c-hole'>blank</b> from our line are all here. The rest is the same for every template.",
  program("render", RENDER, RUNS, { 5: "" }),
);
beat(
  "Try it. Type another name.",
  "The machine works. This is the real function, and it runs on this page while you type.",
  tryIt(),
);

chapter("Update");
beat(
  "Ann goes, Bob comes. What is different?",
  "The paragraph is the same. “Hello, ” is the same. Only the blank has changed, so why draw everything again?",
  change(),
);
beat(
  "The data knows what to watch.",
  "The text reads nothing, so it can never change. The note reads <code>name</code>. So there is only one question to ask.",
  reads(),
);
beat(
  "That gives us a second function.",
  "It gets the old state and the new one. If <code>name</code> is the same, it does nothing. If not, it writes down one small order.",
  program("diff", DIFF, RUNS, { 3: "", 7: "", 8: "" }),
);
beat(
  "Press a name and read the order.",
  "Only this text is changed on the page. Press the same name twice: the list of orders is empty.",
  live(),
);

chapter("All");
beat(
  "The same letters, all the way down.",
  "Follow one colour from the top to the bottom. That is how a string turns into a function.",
  all(),
);

export const HELLO = deck;
