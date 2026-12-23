/**
 * Places instead of ids: whatever changes in the data, carrying out the orders
 * of `diff` on the old page must give the page `render` would make anew.
 */
import { compileToView } from "@pavlus/client/compiler";
import { expect, test } from "vitest";
import type { VNode } from "../../../../framework/client/src/runtime/vnode.ts";
import { compiled } from "../app/ids.ts";
import { board, card, example, label } from "../app/keys.ts";
import {
  carryOut,
  compilePlaces,
  looks,
  type Note,
  type Order,
} from "../app/position.ts";

const FIELDS = ["a", "b", "c", "d", "x", "y", "z"];
const TEMPLATES: Record<string, string> = {
  text: "p\n  span Text\n  | User {x}",
  "if before a text": "p\n  span text\n  if a\n    {x}\n  {y}",
  "two roots and an if between":
    "if a\n  b {x}\np {y}\nif b\n  i one\n  i {z}\nu {x}",
  "else if, else":
    "div\n  if a\n    b {x}\n    | {y}\n  else if b\n    i {y}\n  else\n    | none {z}\n  s {x}",
  "if inside if":
    "div\n  if a\n    b {x}\n    if b\n      i {y}\n      i {z}\n    else\n      | {z}\n    u {y}\n  if c\n    | {x}\n  p {z}",
  "deep after an if":
    "main\n  if a\n    hr\n  section\n    if b\n      h1 {x}\n    ul\n      li fixed\n      li {y}\n      if c\n        li {z}\n      li {x}\n  if d\n    footer {y}",
  "else with a blank":
    "p\n  if a\n    b {x}\n    i fixed\n  else\n    | {y}\n  {z}",
  "empty branch": "p\n  if a\n  else\n    b {x}\n  {y}",
  "match before a sibling":
    "div\n  match a\n    false\n      b {x}\n    b\n      i {y}\n      hr\n    _\n      | none\n  span {z}",
};

/** The framework's own render, without ids and markers. */
const bare = (nodes: VNode[]): Note[] =>
  nodes.flatMap((n): Note[] =>
    n.t === "marker"
      ? []
      : n.t === "text"
        ? [{ t: "text", text: n.text }]
        : [
            {
              t: "el",
              tag: n.tag,
              ...(Object.keys(n.attrs).length > 0 && { attrs: n.attrs }),
              children: bare(n.children),
            },
          ],
  );

function* random(seed: number): Generator<number, never> {
  for (;;) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    yield seed / 2 ** 32;
  }
}

test.each(Object.entries(TEMPLATES))("%s", (_, template) => {
  const places = compilePlaces(template);
  const ids = compiled(template);
  const r = random(7);
  const next = () => r.next().value;
  const state = (): Record<string, unknown> =>
    Object.fromEntries(
      FIELDS.map((f) => [
        f,
        "abcd".includes(f) ? next() < 0.5 : `${f}${Math.floor(next() * 3)}`,
      ]),
    );
  let prev = state();
  let page = places.view.render(prev);
  expect(page).toEqual(bare(ids.view.render(prev)));
  for (let i = 0; i < 400; i++) {
    const to = {
      ...prev,
      ...(next() < 0.5
        ? state()
        : { [FIELDS[Math.floor(next() * 7)]]: state().x }),
    };
    for (const f of "abcd") to[f] = Boolean(to[f]);
    page = carryOut(page, places.view.diff(prev, to));
    expect(page).toEqual(places.view.render(to));
    expect(page).toEqual(bare(ids.view.render(to)));
    prev = to;
  }
});

test("what the orders look like", () => {
  const user = compilePlaces(TEMPLATES.text);
  expect(user.view.diff({ x: "Ann" }, { x: "Bob" })).toEqual<Order[]>([
    { op: "text", at: [0, 1], text: "User Bob" },
  ]);
  const show = compilePlaces(TEMPLATES["if before a text"]);
  const off = { a: false, x: "Ann", y: "Tea" };
  const on = { ...off, a: true };
  expect(show.view.diff(off, { ...off, y: "Milk" })).toEqual<Order[]>([
    { op: "text", at: [0, 1], text: "Milk" },
  ]);
  expect(show.view.diff(on, { ...on, y: "Milk" })).toEqual<Order[]>([
    { op: "text", at: [0, 2], text: "Milk" },
  ]);
  expect(show.view.diff(off, { ...on, y: "Milk" })).toEqual<Order[]>([
    { op: "insert", at: [0, 1], nodes: [{ t: "text", text: "Ann" }] },
    { op: "text", at: [0, 2], text: "Milk" },
  ]);
  expect(show.view.diff(on, off)).toEqual<Order[]>([
    { op: "remove", at: [0, 1], count: 1 },
  ]);
});

test("what goes away is not compared, what stays away neither", () => {
  const { view } = compilePlaces(TEMPLATES["if before a text"]);
  const off = { a: false, x: "Ann", y: "Tea" };
  const on = { ...off, a: true };
  const asks = (prev: object, next: object) => looks(prev, next, view.diff);
  const both = ["prev.y", "next.y"];
  expect(asks(on, { ...off, x: "Bob" })).toEqual(["prev.a", "next.a", ...both]);
  expect(asks(off, { ...off, x: "Bob" })).toEqual([
    "prev.a",
    "next.a",
    ...both,
  ]);
  expect(asks(on, { ...on, x: "Bob" })).toEqual([
    "prev.a",
    "next.a",
    "prev.x",
    "next.x",
    "next.x",
    ...both,
  ]);
});

test("a question for a whole element only where it saves others", () => {
  const three = compilePlaces("p\n  b {x}\n  i {x}\n  u {x}");
  expect(looks({ x: 1 }, { x: 1 }, three.view.diff)).toHaveLength(2);
  expect(compilePlaces(TEMPLATES.text).code).not.toContain("{\n    if");
});

test("rejects unkeyed loops and changing attributes", () => {
  expect(() => compilePlaces("ul\n  for x in xs\n    li {x}")).toThrow(/for/);
  expect(() => compilePlaces("a(href=url) go")).toThrow(/attributes/);
});

test("a keyed multi-root row moves once and its grandchild edits the same text", () => {
  const { prev, next, orders, local, parent } = example("move", 1000);
  expect(local).toEqual([{ op: "text", at: [0, 0], text: "Dana" }]);
  expect(parent).toEqual([{ op: "text", at: [0, 0, 0], text: "Dana" }]);
  expect(orders).toEqual([
    { op: "move", from: [0, 1000], at: [0, 1], count: 2 },
    { op: "text", at: [0, 1, 0, 0], text: "Dana" },
  ]);
  expect(carryOut(board.view.render(prev), orders)).toEqual(
    board.view.render(next),
  );
});

test.each(["move", "other", "insert", "remove", "grow"] as const)(
  "board %s agrees with the full compiler",
  (scenario) => {
    const { prev, next, orders } = example(scenario, 4);
    const Label = compileToView(label.template);
    const Card = compileToView(card.template, { components: { Label } });
    const Board = compileToView(board.template, { components: { Card } });
    const start = board.view.render(prev);
    expect(start).toEqual(bare(Board.render(prev)));
    expect(carryOut(start, orders)).toEqual(bare(Board.render(next)));
    expect(orders.map((o) => o.op)).toEqual([
      scenario === "grow" ? "insert" : scenario === "other" ? "move" : scenario,
      "text",
    ]);
  },
);

test("reordering shared rows reads keys but skips their text", () => {
  const { view } = compilePlaces("for row in rows key row.id\n  li {row.name}");
  let keys = 0;
  let names = 0;
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    get id() {
      keys++;
      return i;
    },
    get name() {
      names++;
      return String(i);
    },
  }));
  expect(view.diff({ rows }, { rows })).toEqual([]);
  expect(keys).toBe(0);
  expect(view.diff({ rows }, { rows: [...rows.slice(1), rows[0]] })).toEqual([
    { op: "move", from: [0], at: [999], count: 1 },
  ]);
  expect(keys).toBe(2000);
  expect(names).toBe(0);
});

test("duplicate or missing keys fail before applying any order", () => {
  const { view } = compilePlaces("for r in rows key r.id\n  b {r.name}");
  for (const rows of [[{ id: 1 }, { id: 1 }], [{}]]) {
    expect(() => view.render({ rows })).toThrow(/key/);
    expect(() => view.diff({ rows: [] }, { rows })).toThrow(/key/);
    expect(() => view.diff({ rows }, { rows: [] })).toThrow(/key/);
  }
});

test("changing the component key replaces the whole fragment at its offset", () => {
  const pair = compilePlaces("b {name}\ni fixed");
  const { view } = compilePlaces(
    'import Pair from "./Pair.pavlus"\nhr\n+Pair(key=k name=name)\nhr',
    { components: { Pair: pair.view } },
  );
  const from = { k: 0, name: "Ada" };
  const to = { ...from, k: 1 };
  expect(view.diff(from, to)).toEqual([
    { op: "remove", at: [1], count: 2 },
    { op: "insert", at: [1], nodes: pair.view.render(to) },
  ]);
  expect(() =>
    compilePlaces('import Pair from "./Pair.pavlus"\n+Pair'),
  ).toThrow(/Pair/);
});

test("the index and the enclosing scope can change on a shared row", () => {
  const { view } = compilePlaces(
    "for row, i in rows key row.id\n  a {prefix} {i} {row.id}",
  );
  const rows = [{ id: "x" }, { id: "y" }];
  const a = { rows, prefix: "Before" };
  for (const b of [
    { ...a, rows: rows.toReversed() },
    { rows, prefix: "Next" },
  ]) {
    const orders = view.diff(a, b);
    expect(orders.filter((o) => o.op === "text")).toHaveLength(2);
    expect(carryOut(view.render(a), orders)).toEqual(view.render(b));
  }
});

test("nested moves translate both endpoints, including preceding siblings", () => {
  const child = compilePlaces("for x in tags key x\n  i {x}");
  const { view } = compilePlaces(
    'import Tags from "./Tags.pavlus"\nsection\n  hr\n  for r in rows key r.id\n    b {r.id}\n    +Tags(tags=r.tags)',
    { components: { Tags: child.view } },
  );
  const a = { id: 1, tags: ["a", "b", "c"] };
  const b = { id: 2, tags: ["x", "y"] };
  const prev = { rows: [a, b] };
  const next = { rows: [b, { ...a, tags: ["b", "c", "a"] }] };
  const orders = view.diff(prev, next);
  expect(orders).toEqual([
    { op: "move", from: [0, 5], at: [0, 1], count: 3 },
    { op: "move", from: [0, 5], at: [0, 7], count: 1 },
  ]);
  expect(carryOut(view.render(prev), orders)).toEqual(view.render(next));
});

test("mixed edits with shrinking, growing and empty fragments match fresh renders", () => {
  const item = compilePlaces(
    "if r.show\n  b {r.name}\n  if r.note\n    i {r.note}",
  );
  const unit = compilePlaces(
    'import Item from "./Item.pavlus"\nif header\n  h1 Hi\nif visible\n  for r in rows key r.id\n    +Item(r=r)\nelse\n  p Hidden\nfooter {end}',
    { components: { Item: item.view } },
  );
  const reference = compileToView(unit.template, {
    components: { Item: compileToView(item.template) },
  });
  const randoms = random(1229);
  const pick = () => randoms.next().value;
  const state = () => {
    const rows = Array.from({ length: 16 }, (_, id) => ({
      id,
      show: pick() < 0.8,
      name: pick() < 0.5 ? "A" : "B",
      note: pick() < 0.5 ? "note" : "",
    })).filter(() => pick() < 0.8);
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(pick() * (i + 1));
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    return {
      header: pick() < 0.5,
      visible: pick() < 0.93,
      rows,
      end: String(pick()),
    };
  };
  let prev = state();
  let page = unit.view.render(prev);
  for (let i = 0; i < 500; i++) {
    const next = state();
    const orders = unit.view.diff(prev, next);
    page = carryOut(page, orders);
    expect(page).toHaveLength(unit.view.size(next));
    expect(page).toEqual(unit.view.render(next));
    expect(page).toEqual(bare(reference.render(next)));
    prev = next;
  }
});

test("nested loops scope identical inner keys to each parent and capture outer fields", () => {
  const { view } = compilePlaces(
    "for team in teams key team.id\n  for item in team.items key item\n    b {team.name} {item} {suffix}\n  p {team.name}",
  );
  const first = { id: 1, name: "Team", items: [1, 2, 3] };
  const second = { id: 2, name: "Other", items: [1, 2] };
  const prev = { teams: [first, second], suffix: "X" };
  const next = { teams: [second, { ...first, items: [3, 1] }], suffix: "Y" };
  const orders = view.diff(prev, next);
  expect(orders.filter((o) => o.op === "move")).toEqual([
    { op: "move", from: [4], at: [0], count: 3 },
    { op: "move", from: [4], at: [3], count: 1 },
  ]);
  expect(carryOut(view.render(prev), orders)).toEqual(view.render(next));
  expect(view.size(next)).toBe(6);
});

test("invisible rows keep their keys while crossing visible siblings", () => {
  const { view } = compilePlaces(
    "for item in items key item.id\n  if item.visible\n    b {item.name}\n    i detail\nfooter {note}",
  );
  const hidden = { id: 1, visible: false, name: "Ada" };
  const shown = { id: 2, visible: true, name: "Ben" };
  const a = { items: [shown, hidden], note: "A" };
  const b = { items: [{ ...hidden, visible: true }, shown], note: "B" };
  expect(view.diff(a, b).map((o) => [o.op, o.at])).toEqual([
    ["insert", [0]],
    ["text", [4, 0]],
  ]);
  expect(view.diff(b, a).map((o) => [o.op, o.at])).toEqual([
    ["remove", [0]],
    ["text", [2, 0]],
  ]);
  for (const [prev, next] of [
    [a, b],
    [b, a],
  ]) {
    expect(carryOut(view.render(prev), view.diff(prev, next))).toEqual(
      view.render(next),
    );
  }
});
