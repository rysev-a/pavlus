import { describe, expect, test } from "vitest";
import type { GEdge, GNode } from "../core/model.ts";
import {
  addNode,
  CATEGORIES,
  connect,
  disconnect,
  fieldsObject,
  fnParamsOf,
  fnSigOf,
  itemText,
  moveNode,
  nodeH,
  nodeW,
  OUT_VIEW,
  outLines,
  parseExample,
  parseItem,
  reaches,
  removeNode,
  SPECS,
  setParams,
  typeOf,
  wrapVal,
} from "../core/model.ts";

const node = (id: string, kind: GNode["kind"]): GNode => ({
  id,
  kind,
  x: 0,
  y: 0,
  ...(kind === "num" ? { value: 1 } : {}),
  ...(kind === "list" ? { items: [1] } : {}),
});

const line: GEdge[] = [
  { id: "e1", from: "a", to: "b", slot: 0 },
  { id: "e2", from: "b", to: "c", slot: 0 },
];

describe("connect", () => {
  const nodes = [
    node("a", "num"),
    node("b", "add"),
    node("c", "out"),
    node("l", "list"),
  ];

  test("a good link lands", () => {
    const r = connect(nodes, [], "a", "b", 0);
    expect("edges" in r && r.edges).toEqual([
      { id: "a>b:0", from: "a", to: "b", slot: 0 },
    ]);
  });

  test("the input's old link is replaced", () => {
    const edges: GEdge[] = [{ id: "old", from: "a", to: "b", slot: 0 }];
    const r = connect(nodes, edges, "a", "b", 0);
    expect("edges" in r && r.edges.filter((e) => e.to === "b")).toEqual([
      { id: "a>b:0", from: "a", to: "b", slot: 0 },
    ]);
  });

  test("a list does not fit a number", () => {
    const r = connect(nodes, [], "l", "b", 0);
    expect("error" in r && r.error).toMatch(/list/);
  });

  test("a number fits the Out either way", () => {
    const r = connect(nodes, [], "a", "c", 0);
    expect("edges" in r).toBe(true);
  });

  test("a circle is refused", () => {
    const adds = [
      node("a", "num"),
      node("x", "add"),
      node("y", "add"),
      node("c", "out"),
    ];
    const chain: GEdge[] = [
      { id: "e1", from: "a", to: "x", slot: 0 },
      { id: "e2", from: "x", to: "y", slot: 0 },
      { id: "e3", from: "y", to: "c", slot: 0 },
    ];
    const r = connect(adds, chain, "y", "x", 0);
    expect("error" in r && r.error).toMatch(/circle/);
  });

  test("a node cannot feed itself", () => {
    const r = connect(nodes, [], "a", "a", 0);
    expect("error" in r && r.error).toMatch(/itself/);
  });

  test("a slot that is not there is refused", () => {
    const r = connect(nodes, [], "a", "b", 5 as 0 | 1);
    expect("error" in r).toBe(true);
  });
});

describe("reaches", () => {
  test("what a link feeds, a loop would feed back", () => {
    expect(reaches(line, "a", "c")).toBe(true);
    expect(reaches(line, "c", "a")).toBe(false);
    expect(reaches(line, "b", "a")).toBe(false);
  });
});

describe("the edits", () => {
  test("add names the new node", () => {
    const nodes = [node("n1", "num"), node("n3", "num")];
    const r = addNode(nodes, "num", 10, 20);
    expect(r.id).toBe("n4");
    expect(r.nodes.at(-1)?.value).toBe(1);
  });

  test("the loop tools land with their defaults", () => {
    const fold = addNode([], "fold", 10, 20).nodes.at(-1)!;
    expect(fold.expr).toBe("(+ acc x)");
    expect(SPECS.fold.ins.map((i) => i.name)).toEqual(["xs", "first", "f"]);
    const repeat = addNode([], "repeat", 10, 20).nodes.at(-1)!;
    expect(repeat.expr).toBe("v");
    expect(SPECS.repeat.ins.map((i) => i.name)).toEqual(["v", "n", "f"]);
    expect(SPECS.put.ins.map((i) => i.name)).toEqual(["xs", "i", "v"]);
    expect(SPECS.item.out?.name).toBe("v");
    expect(SPECS.len.out?.type).toBe("num");
  });

  test("the library holds the loop tools in Iterators, seven tabs in all", () => {
    const iterators = CATEGORIES.find((c) => c.name === "Iterators")!;
    const ks = iterators.items.map((i) => i.k);
    for (const k of ["fold", "repeat", "item", "put", "len"])
      expect(ks).toContain(k);
    expect(CATEGORIES.length).toBe(7);
  });

  test("remove takes the links with it", () => {
    const nodes = [node("a", "num"), node("b", "out")];
    const edges: GEdge[] = [{ id: "e1", from: "a", to: "b", slot: 0 }];
    const r = removeNode(nodes, edges, "a");
    expect(r.nodes).toEqual([nodes[1]]);
    expect(r.edges).toEqual([]);
  });

  test("disconnect takes one link away, only that one", () => {
    const edges: GEdge[] = [
      { id: "e1", from: "a", to: "b", slot: 0 },
      { id: "e2", from: "b", to: "c", slot: 0 },
    ];
    expect(disconnect(edges, "e1")).toEqual([
      { id: "e2", from: "b", to: "c", slot: 0 },
    ]);
    expect(disconnect(edges, "zz")).toEqual(edges);
  });

  test("move rounds and keeps the others", () => {
    const nodes = [node("n1", "num"), node("n2", "num")];
    const r = moveNode(nodes, "n2", 10.6, -3.2);
    expect(r[1]).toMatchObject({ x: 11, y: -3 });
    expect(r[0]).toBe(nodes[0]);
  });

  test("setParams changes one", () => {
    const nodes = [node("n1", "num"), node("n2", "num")];
    const r = setParams(nodes, "n2", { value: 9 });
    expect(r[1]?.value).toBe(9);
    expect(r[0]?.value).toBe(1);
  });
});

describe("parseItem", () => {
  test("a number stays a number; words stay words", () => {
    expect(parseItem("42")).toBe(42);
    expect(parseItem(" 7 ")).toBe(7);
    expect(parseItem("-1.5")).toBe(-1.5);
    expect(parseItem("x")).toBe("x");
    expect(parseItem("")).toBe("");
  });

  test("quotes keep the gaps in words", () => {
    expect(parseItem('"x y"')).toBe("x y");
    expect(parseItem("'a, b'")).toBe("a, b");
  });

  test("itemText quotes only when it must", () => {
    expect(itemText(3)).toBe("3");
    expect(itemText("ab")).toBe("ab");
    expect(itemText("a b")).toBe('"a b"');
    expect(itemText("")).toBe('""');
  });
});

describe("fieldsObject", () => {
  test("numbers become numbers; a field with no key is left out", () => {
    expect(
      fieldsObject([
        { k: "a", v: "1" },
        { k: "name", v: "pio" },
        { k: "", v: "2" },
      ]),
    ).toEqual({ a: 1, name: "pio" });
  });
});

describe("nodeW and nodeH", () => {
  const listAt = (items: (number | string)[]): GNode => ({
    id: "l",
    kind: "list",
    x: 0,
    y: 0,
    items,
  });

  test("an empty or small array keeps its width; more cells grow it", () => {
    expect(nodeW({ id: "n", kind: "num", x: 0, y: 0, value: 1 })).toBe(124);
    expect(nodeW(listAt([]))).toBe(124);
    expect(nodeW(listAt([1, 2]))).toBe(124);
    expect(nodeW(listAt([1, 2, 3, 4]))).toBe(129);
    expect(nodeW(listAt([1, 2, 3, 4, 5, 6, 7]))).toBe(187);
  });

  test("an array stays one row tall, however many items", () => {
    expect(nodeH(listAt([1, 2, 3]))).toBe(56);
    expect(nodeH(listAt([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toBe(56);
  });

  test("a function and a call are the sizes they say", () => {
    expect(nodeW({ id: "f", kind: "fn", x: 0, y: 0, expr: "(* x 2)" })).toBe(
      124,
    );
    expect(nodeH({ id: "c", kind: "call", x: 0, y: 0 })).toBe(76);
  });
});

describe("the Out's answer: the box grows, the rows wrap", () => {
  const outN = (): GNode => ({ id: "o", kind: "out", x: 0, y: 0 });

  test("a short answer keeps the Out as it was; a long one grows it", () => {
    expect(nodeW(outN(), "7")).toBe(124);
    expect(nodeW(outN(), "")).toBe(124);
    expect(nodeH(outN(), "7")).toBe(46);
    const long = "[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]";
    const w = nodeW(outN(), long);
    expect(w).toBeGreaterThan(124);
    expect(w).toBeLessThanOrEqual(OUT_VIEW.maxW);
    expect(nodeH(outN(), long)).toBeGreaterThan(46);
    // no answer, no growth — and the tallest the box may draw is held
    expect(nodeW(outN(), "x".repeat(999))).toBe(OUT_VIEW.maxW);
    expect(nodeH(outN(), "x".repeat(999))).toBeLessThanOrEqual(
      OUT_VIEW.y0 + OUT_VIEW.maxLines * OUT_VIEW.lineH + 5,
    );
  });

  test("the rows break after a comma, and the last carries closed dots", () => {
    const rows = wrapVal(
      "[1, 23, 456, 7891, 23456, 78912, 345678, 9123456, 12345678]",
      14,
      3,
    );
    expect(rows.length).toBe(3);
    for (const r of rows.slice(0, -1)) expect(r.endsWith(",")).toBe(true);
    expect(rows.at(-1)).toMatch(/, …\]$/);
    for (const r of rows) expect(r.length).toBeLessThanOrEqual(14);
    // a plain answer takes plain dots, and short answers stay as they are
    const plain = wrapVal("once upon a time in a plot far away", 10, 3);
    expect(plain.at(-1)).toMatch(/…$/);
    expect(wrapVal("7", 10, 4)).toEqual(["7"]);
    expect(wrapVal("", 10, 4)).toEqual([]);
  });

  test("every row the Out draws fits the box it was given", () => {
    const long =
      "[10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150]";
    const w = nodeW(outN(), long);
    const fit = Math.floor((w - OUT_VIEW.pad * 2) / OUT_VIEW.charW);
    for (const line of outLines(long, w))
      expect(line.length).toBeLessThanOrEqual(fit);
  });
});

describe("the word for what a block is", () => {
  test("values keep their names, the signs are operators, the named blocks are functions", () => {
    expect(typeOf("num")).toBe("number");
    expect(typeOf("str")).toBe("text");
    expect(typeOf("list")).toBe("array");
    expect(typeOf("obj")).toBe("object");
    expect(typeOf("add")).toBe("operator");
    expect(typeOf("gt")).toBe("operator");
    expect(typeOf("map")).toBe("function");
    expect(typeOf("fn")).toBe("function");
    expect(typeOf("if")).toBe("condition");
    expect(typeOf("call")).toBe("call");
    expect(typeOf("arg")).toBe("input");
    expect(typeOf("out")).toBe("output");
  });
});

describe("fnParamsOf", () => {
  test("what was declared wins; then the In blocks; then plain x and y", () => {
    const declared: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      params: [
        { name: "x", type: "num", ex: "7" },
        { name: "y", type: "list", ex: "[1]" },
      ],
    };
    expect(fnParamsOf(declared)).toEqual(declared.params);
    const fromBody: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      body: {
        nodes: [
          { id: "a", kind: "arg", x: 0, y: 0, name: "x" },
          { id: "b", kind: "arg", x: 0, y: 40, name: "y" },
        ],
        edges: [],
      },
    };
    expect(fnParamsOf(fromBody)).toEqual([
      { name: "x", type: "any", ex: "" },
      { name: "y", type: "any", ex: "" },
    ]);
    expect(fnParamsOf({ id: "f", kind: "fn", x: 0, y: 0 })).toEqual([
      { name: "x", type: "any", ex: "" },
      { name: "y", type: "any", ex: "" },
    ]);
  });
});

describe("parseExample", () => {
  test("a num reads numbers only", () => {
    expect(parseExample({ name: "x", type: "num", ex: " 42 " })).toBe(42);
    expect(parseExample({ name: "x", type: "num", ex: "-1.5" })).toBe(-1.5);
    expect(parseExample({ name: "x", type: "num", ex: "seven" })).toBe(null);
    expect(parseExample({ name: "x", type: "num", ex: "" })).toBe(null);
  });

  test("words stay words; quotes keep the gaps", () => {
    expect(parseExample({ name: "x", type: "str", ex: "hi there" })).toBe(
      "hi there",
    );
    expect(parseExample({ name: "x", type: "str", ex: '" a b "' })).toBe(
      " a b ",
    );
  });

  test("a list must come out an array", () => {
    expect(parseExample({ name: "x", type: "list", ex: '[1, "a"]' })).toEqual([
      1,
      "a",
    ]);
    expect(parseExample({ name: "x", type: "list", ex: "1, 2" })).toBe(null);
    expect(parseExample({ name: "x", type: "list", ex: '{"a":1}' })).toBe(null);
  });

  test("an object must come out a plain object", () => {
    expect(parseExample({ name: "x", type: "obj", ex: '{"a":1}' })).toEqual({
      a: 1,
    });
    expect(parseExample({ name: "x", type: "obj", ex: "[1]" })).toBe(null);
    expect(parseExample({ name: "x", type: "obj", ex: "nope" })).toBe(null);
  });

  test("any takes JSON, then a number, then the words as they are", () => {
    expect(parseExample({ name: "x", type: "any", ex: "[1, 2]" })).toEqual([
      1, 2,
    ]);
    expect(parseExample({ name: "x", type: "any", ex: "42" })).toBe(42);
    expect(parseExample({ name: "x", type: "any", ex: "hello" })).toBe("hello");
  });
});

describe("fnSigOf", () => {
  test("kinds declared show on the block; all-any shows nothing", () => {
    expect(fnSigOf({ id: "f", kind: "fn", x: 0, y: 0 })).toBe("");
    expect(
      fnSigOf({
        id: "f",
        kind: "fn",
        x: 0,
        y: 0,
        params: [
          { name: "x", type: "num", ex: "" },
          { name: "y", type: "list", ex: "" },
        ],
      }),
    ).toBe("(x num y list)");
  });
});
