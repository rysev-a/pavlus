import { describe, expect, test } from "vitest";
import { program } from "../core/codegen.ts";
import { evaluate, fmt } from "../core/engine.ts";
import type { GEdge, GNode } from "../core/model.ts";

const num = (id: string, value: number): GNode => ({
  id,
  kind: "num",
  x: 0,
  y: 0,
  value,
});
const list = (id: string, items: number[]): GNode => ({
  id,
  kind: "list",
  x: 0,
  y: 0,
  items,
});
const more = (id: string, kind: GNode["kind"], expr?: string): GNode => ({
  id,
  kind,
  x: 0,
  y: 0,
  ...(expr !== undefined ? { expr } : {}),
});
const link = (
  id: string,
  from: string,
  to: string,
  slot: 0 | 1 | 2 = 0,
): GEdge => ({
  id,
  from,
  to,
  slot,
});

describe("evaluate", () => {
  test("two numbers into a function, one number out", () => {
    const nodes = [
      num("n1", 7),
      num("n2", 5),
      more("n3", "mul"),
      more("n4", "out"),
    ];
    const edges = [
      link("e1", "n1", "n3", 0),
      link("e2", "n2", "n3", 1),
      link("e3", "n3", "n4"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.n3).toBe("35");
    expect(vals.n4).toBe("35");
    expect(errs).toEqual({});
  });

  test("the pipelines: map, then filter, then sort", () => {
    const nodes = [
      list("l", [6, 2, 8, 4]),
      more("m", "map", "(* x 10)"),
      more("f", "filter", "(> x 25)"),
      more("s", "sort"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "m"),
      link("e2", "m", "f"),
      link("e3", "f", "s"),
      link("e4", "s", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.l).toBe("[6, 2, 8, 4]");
    expect(vals.m).toBe("[60, 20, 80, 40]");
    expect(vals.f).toBe("[60, 80, 40]");
    expect(vals.s).toBe("[40, 60, 80]");
    expect(vals.o).toBe("[40, 60, 80]");
    expect(errs).toEqual({});
  });

  test("a missing input says what it wants", () => {
    const nodes = [num("n1", 1), more("n2", "add")];
    const edges = [link("e1", "n1", "n2", 0)];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs.n2).toBe("needs b");
    expect(vals.n2).toBe("");
  });

  test("a broken body marks the node, not the plot", () => {
    const nodes = [
      list("l", [1]),
      more("m", "map", "(+ x y)"),
      more("o", "out"),
    ];
    const edges = [link("e1", "l", "m"), link("e2", "m", "o")];
    const { errs } = evaluate(nodes, edges);
    expect(errs.m).toMatch(/y/);
  });

  test("a loop is caught and named", () => {
    const nodes = [num("n1", 1), more("n2", "add"), more("n3", "out")];
    const edges = [
      link("e1", "n1", "n2", 0),
      link("e2", "n2", "n3"),
      // n2 would feed itself through the Out: the graph is not a tree of calls
      link("e3", "n2", "n2", 1),
    ];
    const { errs } = evaluate(nodes, edges);
    expect(errs.n2).toMatch(/circle/);
  });

  test("the sort takes an order over a and b", () => {
    const nodes = [
      list("l", [3, 1, 2]),
      more("s", "sort", "(- b a)"),
      more("o", "out"),
    ];
    const edges = [link("e1", "l", "s"), link("e2", "s", "o")];
    const { vals } = evaluate(nodes, edges);
    expect(vals.s).toBe("[3, 2, 1]");
  });

  test("a map, a filter or a flatMap without a function is an error", () => {
    const nodes = [
      list("l", [1, 2]),
      more("f", "filter"),
      more("m", "map"),
      more("fl", "flat"),
    ];
    const edges = [
      link("e1", "l", "f"),
      link("e2", "l", "m"),
      link("e3", "l", "fl"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs.f).toMatch(/function/);
    expect(errs.m).toMatch(/function/);
    expect(errs.fl).toMatch(/function/);
    expect(vals.f).toBe("");
    expect(vals.m).toBe("");
    expect(vals.fl).toBe("");
  });

  test("a function must be composed of elements: empty, a bare name or a number is not", () => {
    const nodes: GNode[] = [
      { id: "f1", kind: "fn", x: 0, y: 0 },
      { id: "f2", kind: "fn", x: 0, y: 0, expr: "x" },
      { id: "f3", kind: "fn", x: 0, y: 0, expr: "42" },
    ];
    const { vals, errs } = evaluate(nodes, []);
    expect(errs.f1).toMatch(/empty/);
    expect(errs.f2).toMatch(/elements/);
    expect(errs.f3).toMatch(/elements/);
    expect(vals.f1).toBe("");
    expect(vals.f2).toBe("");
    expect(vals.f3).toBe("");
  });

  test("a function defines its inputs: nothing left free is not a function", () => {
    const nodes: GNode[] = [
      num("a", 3),
      { id: "f1", kind: "fn", x: 0, y: 0, expr: "(+ 1 2)" },
      { id: "f2", kind: "fn", x: 0, y: 0, expr: "(* x 2)" },
    ];
    const edges = [link("e1", "a", "f2", 0)];
    const { vals, errs } = evaluate(nodes, edges);
    // (+ 1 2) uses no name at all — no input interface
    expect(errs.f1).toMatch(/free/);
    // x is wired to a number — nothing is left to be the function's input
    expect(errs.f2).toMatch(/free/);
    expect(vals.f1).toBe("");
    expect(vals.f2).toBe("");
  });

  test("division by zero says so", () => {
    const nodes = [num("a", 1), num("b", 0), more("d", "div")];
    const edges = [link("e1", "a", "d", 0), link("e2", "b", "d", 1)];
    const { errs } = evaluate(nodes, edges);
    expect(errs.d).toMatch(/zero/);
  });

  test("sum and flatMap over a list", () => {
    const nodes = [
      list("l", [1, 2, 3]),
      more("fl", "flat", "(list x x)"),
      more("s", "sum"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "fl"),
      link("e2", "fl", "s"),
      link("e3", "s", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.fl).toBe("[1, 1, 2, 2, 3, 3]");
    expect(vals.s).toBe("12");
    expect(vals.o).toBe("12");
    expect(errs).toEqual({});
  });

  test("fold walks the list carrying its accumulator", () => {
    const nodes = [
      list("l", [1, 2, 3]),
      num("z", 0),
      more("fd", "fold", "(+ acc x)"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "fd", 0),
      link("e2", "z", "fd", 1),
      link("e3", "fd", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.fd).toBe("6");
    expect(vals.o).toBe("6");
    expect(errs).toEqual({});
  });

  test("fold starts from an empty list when first is not wired", () => {
    const nodes = [list("l", [1, 2]), more("fd", "fold", "(cat acc (list x))")];
    const edges = [link("e1", "l", "fd", 0)];
    const { vals } = evaluate(nodes, edges);
    expect(vals.fd).toBe("[1, 2]");
  });

  test("a fold without a function is an error", () => {
    const nodes = [list("l", [1]), more("fd", "fold")];
    const edges = [link("e1", "l", "fd", 0)];
    const { errs } = evaluate(nodes, edges);
    expect(errs.fd).toMatch(/function/);
  });

  test("repeat applies its body n times over", () => {
    const nodes = [
      list("l", [3, 1]),
      num("n", 2),
      more("rp", "repeat", "(rev v)"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "rp", 0),
      link("e2", "n", "rp", 1),
      link("e3", "rp", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.rp).toBe("[3, 1]");
    expect(vals.o).toBe("[3, 1]");
    expect(errs).toEqual({});
  });

  test("repeat without a body, a bad n, or a big n says what it wants", () => {
    const nodes = [
      num("one", 1),
      num("half", 1.5),
      num("big", 20001),
      more("rp1", "repeat"),
      more("rp2", "repeat", "(+ v 1)"),
      more("rp3", "repeat", "(+ v 1)"),
    ];
    const edges = [
      link("e1", "one", "rp1", 0),
      link("e6", "one", "rp1", 1),
      link("e2", "one", "rp2", 0),
      link("e3", "half", "rp2", 1),
      link("e4", "big", "rp3", 1),
      link("e5", "one", "rp3", 0),
    ];
    const { errs } = evaluate(nodes, edges);
    expect(errs.rp1).toMatch(/body/);
    expect(errs.rp2).toMatch(/n wants/);
    expect(errs.rp3).toMatch(/10000/);
  });

  test("item, put and len: the boxes of a list", () => {
    const nodes = [
      list("l", [5, 6, 7]),
      num("i", 1),
      num("v", 9),
      more("it", "item"),
      more("pu", "put"),
      more("ln", "len"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "it", 0),
      link("e2", "i", "it", 1),
      link("e3", "l", "pu", 0),
      link("e4", "i", "pu", 1),
      link("e5", "v", "pu", 2),
      link("e6", "l", "ln"),
      link("e7", "it", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.it).toBe("6");
    expect(vals.pu).toBe("[5, 9, 7]");
    expect(vals.ln).toBe("3");
    expect(vals.o).toBe("6");
    expect(errs).toEqual({});
  });

  test("item and put outside the list say so", () => {
    const nodes = [
      list("l", [5]),
      num("i", 3),
      num("v", 9),
      more("it", "item"),
      more("pu", "put"),
    ];
    const edges = [
      link("e1", "l", "it", 0),
      link("e2", "i", "it", 1),
      link("e3", "l", "pu", 0),
      link("e4", "i", "pu", 1),
      link("e5", "v", "pu", 2),
    ];
    const { errs } = evaluate(nodes, edges);
    expect(errs.it).toMatch(/outside/);
    expect(errs.pu).toMatch(/outside/);
  });

  test("the bubble sort: repeat of a fold that swaps the big neighbour", () => {
    const pass =
      "(fold v (list) (fn (acc x) (if (and (> (len acc) 0) (> (nth acc (- (len acc) 1)) x)) (cat (take acc (- (len acc) 1)) (list x (nth acc (- (len acc) 1)))) (cat acc (list x)))))";
    const nodes = [
      list("l", [5, 1, 4, 2, 8]),
      more("ln", "len"),
      more("rp", "repeat", pass),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "ln"),
      link("e2", "l", "rp", 0),
      link("e3", "ln", "rp", 1),
      link("e4", "rp", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.rp).toBe("[1, 2, 4, 5, 8]");
    expect(vals.o).toBe("[1, 2, 4, 5, 8]");
    expect(errs).toEqual({});
  });

  test("text flows: split, slice and join", () => {
    const word = (id: string, text: string): GNode => ({
      id,
      kind: "str",
      x: 0,
      y: 0,
      text,
    });
    const nodes: GNode[] = [
      word("t", "a,b,c"),
      more("sp", "split"),
      { id: "sl", kind: "slice", x: 0, y: 0, from: "0", to: "2" },
      { id: "j", kind: "join", x: 0, y: 0, sep: " - " },
      more("o", "out"),
    ];
    const edges = [
      link("e1", "t", "sp"),
      link("e2", "sp", "sl"),
      link("e3", "sl", "j"),
      link("e4", "j", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.sp).toBe('["a", "b", "c"]');
    expect(vals.sl).toBe('["a", "b"]');
    expect(vals.j).toBe("a - b");
    expect(vals.o).toBe("a - b");
    expect(errs).toEqual({});
  });

  test("if and switch pick a side by the condition", () => {
    const nodes = [
      num("c1", 1),
      num("c0", 0),
      num("a", 10),
      num("b", 20),
      more("i", "if"),
      more("w", "switch"),
    ];
    const edges = [
      link("e1", "c1", "i", 0),
      link("e2", "a", "i", 1),
      link("e3", "b", "i", 2),
      link("e4", "c0", "w", 0),
      link("e5", "a", "w", 1),
      link("e6", "b", "w", 2),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.i).toBe("10");
    expect(vals.w).toBe("10");
    expect(errs).toEqual({});
  });

  test("a string and an object node hold what you typed", () => {
    const nodes: GNode[] = [
      { id: "t", kind: "str", x: 0, y: 0, text: "hello" },
      {
        id: "j",
        kind: "obj",
        x: 0,
        y: 0,
        fields: [
          { k: "a", v: "1" },
          { k: "name", v: "pio" },
        ],
      },
      more("o", "out"),
    ];
    const edges = [link("e1", "j", "o")];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.t).toBe("hello");
    expect(vals.j).toBe('{"a":1,"name":"pio"}');
    expect(vals.o).toBe('{"a":1,"name":"pio"}');
    expect(errs).toEqual({});
  });

  test("a field with no key is left out of the object", () => {
    const nodes: GNode[] = [
      {
        id: "j",
        kind: "obj",
        x: 0,
        y: 0,
        fields: [
          { k: "", v: "2" },
          { k: "a", v: "1" },
        ],
      },
    ];
    const { vals } = evaluate(nodes, []);
    expect(vals.j).toBe('{"a":1}');
  });

  test("a list holds numbers and words together", () => {
    const nodes: GNode[] = [
      { id: "l", kind: "list", x: 0, y: 0, items: ["a", 2] },
      more("o", "out"),
    ];
    const edges = [link("e1", "l", "o")];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.l).toBe('["a", 2]');
    expect(vals.o).toBe('["a", 2]');
    expect(errs).toEqual({});
  });

  test("a list of words joins with a separator", () => {
    const nodes: GNode[] = [
      { id: "l", kind: "list", x: 0, y: 0, items: ["pio", "ada"] },
      { id: "j", kind: "join", x: 0, y: 0, sep: ", " },
      more("o", "out"),
    ];
    const edges = [link("e1", "l", "j"), link("e2", "j", "o")];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.j).toBe("pio, ada");
    expect(vals.o).toBe("pio, ada");
    expect(errs).toEqual({});
  });

  test("objects flow: get a field, map it, sum it", () => {
    const people = [
      { name: "pio", age: 33 },
      { name: "ada", age: 12 },
    ];
    const nodes: GNode[] = [
      { id: "l", kind: "list", x: 0, y: 0, items: people },
      more("m", "map", '(get x "age")'),
      more("f", "filter", '(> (get x "age") 20)'),
      more("g", "map", '(get x "age")'),
      more("s", "sum"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "m"),
      link("e2", "l", "f"),
      link("e3", "f", "g"),
      link("e4", "g", "s"),
      link("e5", "s", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.m).toBe("[33, 12]");
    expect(vals.f).toBe('[{"name":"pio","age":33}]');
    expect(vals.g).toBe("[33]");
    expect(vals.s).toBe("33");
    expect(vals.o).toBe("33");
    expect(errs).toEqual({});
  });

  test("a function node is applied by a call", () => {
    const nodes: GNode[] = [
      num("a", 21),
      { id: "f", kind: "fn", x: 0, y: 0, expr: "(* x 2)" },
      { id: "c", kind: "call", x: 0, y: 0 },
      more("o", "out"),
    ];
    const edges = [
      link("e1", "f", "c", 0),
      link("e2", "a", "c", 1),
      link("e3", "c", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.f).toBe("(fn x)");
    expect(vals.c).toBe("42");
    expect(vals.o).toBe("42");
    expect(errs).toEqual({});
  });

  test("a wired input of a function is fixed: a partial application", () => {
    const nodes: GNode[] = [
      num("ten", 10),
      num("five", 5),
      { id: "f", kind: "fn", x: 0, y: 0, expr: "(+ x y)" },
      { id: "c", kind: "call", x: 0, y: 0 },
      more("o", "out"),
    ];
    const edges = [
      link("e1", "ten", "f", 0),
      link("e2", "f", "c", 0),
      link("e3", "five", "c", 1),
      link("e4", "c", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.f).toBe("(fn y)");
    expect(vals.c).toBe("15");
    expect(errs).toEqual({});
  });

  test("if takes a yes/no from a call", () => {
    const nodes: GNode[] = [
      num("a", 5),
      { id: "f", kind: "fn", x: 0, y: 0, expr: "(> x 4)" },
      { id: "c", kind: "call", x: 0, y: 0 },
      num("yes", 10),
      num("no", 0),
      more("i", "if"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "f", "c", 0),
      link("e2", "a", "c", 1),
      link("e3", "c", "i", 0),
      link("e4", "yes", "i", 1),
      link("e5", "no", "i", 2),
      link("e6", "i", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(vals.c).toBe("true");
    expect(vals.o).toBe("10");
    expect(errs).toEqual({});
  });
});

describe("program", () => {
  test("the demo graph is the program it shows", () => {
    const nodes = [
      list("n1", [6, 2, 8, 4]),
      more("n2", "map", "(* x 10)"),
      more("n3", "filter", "(> x 25)"),
      more("n4", "sort"),
      more("n5", "out"),
    ];
    const edges = [
      link("e1", "n1", "n2"),
      link("e2", "n2", "n3"),
      link("e3", "n3", "n4"),
      link("e4", "n4", "n5"),
    ];
    expect(program(nodes, edges)).toBe(
      "(define out1\n  (sort (filter (lambda (x) (> x 25)) (map (lambda (x) (* x 10)) (list 6 2 8 4)))))",
    );
  });

  test("no Out, no program but a word", () => {
    expect(program([num("n1", 1)], [])).toMatch(/Out/);
  });

  test("a missing link shows as a hole", () => {
    const nodes = [more("n1", "add"), more("n2", "out")];
    const edges = [link("e1", "n1", "n2")];
    expect(program(nodes, edges)).toContain("(+ _ _)");
  });
});

describe("fmt", () => {
  test("numbers are trimmed, lists shortened", () => {
    expect(fmt(1.5)).toBe("1.5");
    expect(fmt(0.30000000000000004)).toBe("0.3");
    expect(fmt([1, 2, 3])).toBe("[1, 2, 3]");
    expect(fmt(Array.from({ length: 12 }, (_, i) => i))).toMatch(/…/);
  });
});

describe("composed functions", () => {
  // a Function block whose scheme doubles x: In x → mul (x, 2) → Out
  const double = (id: string): GNode => ({
    id,
    kind: "fn",
    x: 0,
    y: 0,
    body: {
      nodes: [
        { id: "x", kind: "arg", name: "x", x: 0, y: 0 },
        num("two", 2),
        more("m", "mul"),
        more("r", "out"),
      ],
      edges: [
        link("b1", "x", "m", 0),
        link("b2", "two", "m", 1),
        link("b3", "m", "r"),
      ],
    },
  });

  test("a diagram function answers through a Call", () => {
    const nodes = [
      num("n1", 7),
      double("f"),
      more("c", "call"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "f", "c", 0),
      link("e2", "n1", "c", 1),
      link("e3", "c", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs).toEqual({});
    expect(vals.c).toBe("14");
  });

  test("a diagram function works wired into fold's f", () => {
    const addAcc = (id: string): GNode => ({
      id,
      kind: "fn",
      x: 0,
      y: 0,
      body: {
        nodes: [
          { id: "x", kind: "arg", name: "x", x: 0, y: 0 },
          { id: "y", kind: "arg", name: "y", x: 0, y: 0 },
          more("a", "add"),
          more("r", "out"),
        ],
        edges: [
          link("b1", "x", "a", 0),
          link("b2", "y", "a", 1),
          link("b3", "a", "r"),
        ],
      },
    });
    const nodes = [
      list("l", [1, 2, 3]),
      num("z", 0),
      addAcc("f"),
      more("fd", "fold"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "fd", 0),
      link("e2", "z", "fd", 1),
      link("e3", "f", "fd", 2),
      link("e4", "fd", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs).toEqual({});
    expect(vals.fd).toBe("6");
  });

  test("a diagram function works wired into repeat's f", () => {
    const nodes = [
      num("n", 3),
      num("t", 3),
      double("f"),
      more("rp", "repeat"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "n", "rp", 0),
      link("e2", "t", "rp", 1),
      link("e3", "f", "rp", 2),
      link("e4", "rp", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs).toEqual({});
    // v doubles three times: 3 → 6 → 12 → 24
    expect(vals.rp).toBe("24");
  });

  test("an unwired In answers nothing until its function runs", () => {
    const nodes = [
      { id: "x", kind: "arg", name: "x", x: 0, y: 0 } as GNode,
      more("o", "out"),
    ];
    const edges = [link("e1", "x", "o")];
    const { errs } = evaluate(nodes, edges);
    expect(errs.x).toMatch(/while its function runs/);
  });

  test("the small blocks: take, cat, and the comparisons", () => {
    const nodes = [
      list("l", [4, 1, 3]),
      num("one", 1),
      num("two", 2),
      more("tk", "take"),
      more("ct", "cat"),
      more("g", "gt"),
      more("nd", "and"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "tk", 0),
      link("e2", "two", "tk", 1),
      link("e3", "tk", "ct", 0),
      link("e4", "l", "ct", 1),
      link("e5", "one", "g", 0),
      link("e6", "two", "g", 1),
      link("e7", "g", "nd", 0),
      link("e8", "one", "nd", 1),
      link("e9", "ct", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs).toEqual({});
    expect(vals.tk).toBe("[4, 1]");
    expect(vals.ct).toBe("[4, 1, 4, 1, 3]");
    expect(vals.nd).toBe("false");
  });

  test("and reads a broken input as no, not as an error", () => {
    const nodes = [
      list("l", []),
      num("zero", 0),
      more("ln", "len"),
      more("g", "gt"),
      more("it", "item"),
      num("one", 1),
      more("sb", "sub"),
      more("nd", "and"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "l", "ln"),
      link("e2", "ln", "g", 0),
      link("e3", "zero", "g", 1),
      link("e4", "l", "it", 0),
      link("e5", "sb", "it", 1),
      link("e6", "ln", "sb", 0),
      link("e7", "one", "sb", 1),
      link("e8", "g", "nd", 0),
      link("e9", "it", "nd", 1),
      link("e10", "nd", "o"),
    ];
    const { vals, errs } = evaluate(nodes, edges);
    expect(errs.o).toBeUndefined();
    expect(vals.nd).toBe("false");
  });
});

describe("program of a composed function", () => {
  test("a Function's body reads as the lambda it is", () => {
    const f: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      body: {
        nodes: [
          { id: "x", kind: "arg", name: "x", x: 0, y: 0 },
          num("two", 2),
          more("m", "mul"),
          more("r", "out"),
        ],
        edges: [
          link("b1", "x", "m", 0),
          link("b2", "two", "m", 1),
          link("b3", "m", "r"),
        ],
      },
    };
    const nodes = [num("n1", 3), f, more("c", "call"), more("o", "out")];
    const edges = [
      link("e1", "f", "c", 0),
      link("e2", "n1", "c", 1),
      link("e3", "c", "o"),
    ];
    expect(program(nodes, edges)).toContain("(lambda (x) (* x 2))");
  });

  test("a wired f replaces the text lambda", () => {
    const f: GNode = {
      id: "f",
      kind: "fn",
      x: 0,
      y: 0,
      body: {
        nodes: [
          { id: "x", kind: "arg", name: "x", x: 0, y: 0 },
          num("two", 2),
          more("m", "mul"),
          more("r", "out"),
        ],
        edges: [
          link("b1", "x", "m", 0),
          link("b2", "two", "m", 1),
          link("b3", "m", "r"),
        ],
      },
    };
    const nodes = [list("l", [1]), f, more("m", "map"), more("o", "out")];
    const edges = [
      link("e1", "l", "m", 0),
      link("e2", "f", "m", 1),
      link("e3", "m", "o"),
    ];
    expect(program(nodes, edges)).toContain(
      "(map (lambda (x) (* x 2)) (list 1))",
    );
  });
});

describe("evaluate in definition mode", () => {
  // the body of a Function being composed: an In, an add that wants it, an Out
  const body = (): { nodes: GNode[]; edges: GEdge[] } => ({
    nodes: [
      { id: "x", kind: "arg", x: 0, y: 0, name: "x" },
      more("a", "add"),
      more("o", "out"),
    ],
    edges: [link("e1", "x", "a", 0), link("e2", "a", "o")],
  });

  test("an In with nothing yet is quiet, and so is all it feeds", () => {
    const { nodes, edges } = body();
    const { errs, vals } = evaluate(nodes, edges, undefined, true);
    expect(errs).toEqual({});
    expect(vals.a).toBe("");
    expect(vals.o).toBe("");
  });

  test("with the mode off the same board speaks up", () => {
    const { nodes, edges } = body();
    const { errs } = evaluate(nodes, edges);
    expect(errs.x).toMatch(/answers only/);
    expect(errs.a).toMatch(/waits for a/);
    expect(errs.o).toMatch(/waits for/);
  });

  test("a real fault still shows: division by zero is not a missing input", () => {
    const nodes = [num("a", 1), num("b", 0), more("d", "div")];
    const edges = [link("e1", "a", "d", 0), link("e2", "b", "d", 1)];
    const { errs } = evaluate(nodes, edges, undefined, true);
    expect(errs.d).toMatch(/zero/);
  });

  test("a seeded In answers even in the mode", () => {
    const nodes: GNode[] = [
      { id: "x", kind: "arg", x: 0, y: 0, name: "x" },
      { id: "y", kind: "arg", x: 0, y: 40, name: "y" },
      more("a", "add"),
      more("o", "out"),
    ];
    const edges = [
      link("e1", "x", "a", 0),
      link("e2", "y", "a", 1),
      link("e3", "a", "o"),
    ];
    const seed = new Map([
      ["x", 7],
      ["y", 5],
    ]);
    const { vals, errs } = evaluate(nodes, edges, seed, true);
    expect(errs).toEqual({});
    expect(vals.a).toBe("12");
    expect(vals.o).toBe("12");
  });
});
