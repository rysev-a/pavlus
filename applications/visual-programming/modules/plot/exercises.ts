// One hundred and fifty-one small tasks for learning to think in pipelines. Every
// one gives the data and an Out; the plot between them is yours to build. Each
// carries a solution graph — `expected` is read off that solution when the
// module loads, so an answer is always what the plot itself would show — and
// a demo: the moving steps of an algorithm, or the graph running node by node.

import { evaluate } from "../../core/engine.ts";
import type { GNode } from "../../core/model.ts";
import { ALGO_A } from "./ex-algo.ts";
import { ALGO_B } from "./ex-algo2.ts";
import {
  argN,
  at,
  type Exercise,
  e,
  ex,
  fnBody,
  fnN,
  type Graph,
  g,
  listN,
  num,
  objN,
  op,
  out,
  strN,
} from "./ex-kit.ts";

/** A parent section of the menu: its name, the ids it spans, and its mark. */
export interface ExSection {
  name: string;
  from: string;
  to: string;
  icon: string;
}

/** The menu's sections, first id to last, in reading order. */
export const EX_SECTIONS: ExSection[] = [
  { name: "numbers", from: "e01", to: "e10", icon: "1+" },
  { name: "list to a number", from: "e11", to: "e15", icon: "Σ" },
  { name: "a list out", from: "e16", to: "e20", icon: "≡" },
  { name: "flat and text", from: "e21", to: "e25", icon: "T" },
  { name: "functions", from: "e26", to: "e30", icon: "λ" },
  { name: "deep compose", from: "c01", to: "c01", icon: "λ5" },
  { name: "objects", from: "e31", to: "e35", icon: "{}" },
  { name: "discount rules", from: "e36", to: "e40", icon: "%" },
  { name: "capstones", from: "e41", to: "e50", icon: "★" },
  { name: "first steps", from: "a01", to: "a05", icon: "01" },
  { name: "sorting", from: "a06", to: "a13", icon: "↓" },
  { name: "trees", from: "a14", to: "a28", icon: "Y" },
  { name: "graphs", from: "a29", to: "a48", icon: "※" },
  { name: "dynamic", from: "a49", to: "a63", icon: "dp" },
  { name: "string algorithms", from: "a64", to: "a81", icon: "abc" },
  { name: "hash tables", from: "a82", to: "a100", icon: "#" },
];

/** Which section an exercise sits in (ids read as letter + number). */
export const sectionOf = (id: string): string => {
  const n = Number(id.slice(1));
  const hit = EX_SECTIONS.find(
    (s) =>
      id[0] === s.from[0] &&
      n >= Number(s.from.slice(1)) &&
      n <= Number(s.to.slice(1)),
  );
  return hit?.name ?? "more";
};

// ---- columns: 40 · 240 · 400 · 560 · 720 · 860 · 1000, rows every 80 ----

/** One rung of the deep ladder: In x flows into `next` (a Function), one is
    added, the Out answers. The ids carry the rung's number, so the whole
    ladder is five Functions, each composed of the one below it. `extra`
    functions sit beside the chain on the same board — spare rooms to step
    into, so the crumbs can be watched swapping between children. */
const deepRung = (
  next: GNode,
  s: string,
  name: string,
  extra: GNode[] = [],
): GNode =>
  fnBody(
    `f${s}`,
    240,
    60,
    g(
      [
        argN(`x${s}`, "x", 40, 60),
        next,
        ...extra,
        op(`c${s}`, "call", 400, 60),
        num(`n${s}`, 1, 400, 220),
        op(`a${s}`, "add", 560, 60),
        out(`r${s}`, 720, 60),
      ],
      [
        e(`b1${s}`, next.id, `c${s}`, 0),
        e(`b2${s}`, `x${s}`, `c${s}`, 1),
        e(`b3${s}`, `c${s}`, `a${s}`, 0),
        e(`b4${s}`, `n${s}`, `a${s}`, 1),
        e(`b5${s}`, `a${s}`, `r${s}`),
      ],
    ),
    name,
  );

/** A side function of one input: it answers k·x on its own ("self" squares
    x) and waits for a caller, untouched by the chain that answers. */
const sideFn = (
  id: string,
  name: string,
  k: number | "self",
  y: number,
): GNode =>
  fnBody(
    id,
    240,
    y,
    g(
      [
        argN(`${id}x`, "x", 40, 60),
        ...(k === "self" ? [] : [num(`${id}n`, k, 400, 220)]),
        op(`${id}m`, "mul", 560, 60),
        out(`${id}r`, 720, 60),
      ],
      [
        e(`${id}w1`, `${id}x`, `${id}m`, 0),
        e(`${id}w2`, k === "self" ? `${id}x` : `${id}n`, `${id}m`, 1),
        e(`${id}w3`, `${id}m`, `${id}r`),
      ],
    ),
    name,
  );

/** The five-deep ladder, built from the smallest function up: f5 adds one,
    every rung above calls it one deeper and adds one more. The third level
    (the board inside "four deep") keeps three side functions beside the
    chain, for stepping in and out and watching the crumbs swap. */
const fiveDeep = deepRung(
  deepRung(
    deepRung(
      deepRung(fnN("f5", "(+ x 1)", 240, 60), "4", "two deep"),
      "3",
      "three deep",
    ),
    "2",
    "four deep",
    [
      sideFn("g1", "double", 2, 220),
      sideFn("g2", "triple", 3, 380),
      sideFn("g3", "square", "self", 540),
    ],
  ),
  "1",
  "five deep",
);

const BASE_EXERCISES: Exercise[] = [
  // ---- 01–10: the numbers ----
  ex(
    "e01",
    "First sum",
    "Make the Out show what 7 and 5 add up to.",
    "Add a + from the Math panel. Link a number into each of its inputs, then link the + into the Out.",
    g([num("a", 7, 40, 40), num("b", 5, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 7, 40, 40),
        num("b", 5, 40, 120),
        op("m", "add", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e02",
    "Take away",
    "Make the Out show 12 with 5 taken from it.",
    "The − node subtracts: the first link is what you have, the second is what goes.",
    g([num("a", 12, 40, 40), num("b", 5, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 12, 40, 40),
        num("b", 5, 40, 120),
        op("m", "sub", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e03",
    "Times",
    "Make the Out show 6 times 7.",
    "A × node multiplies whatever lands in its two inputs.",
    g([num("a", 6, 40, 40), num("b", 7, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 6, 40, 40),
        num("b", 7, 40, 120),
        op("m", "mul", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e04",
    "Share it",
    "Make the Out show 100 split into 4 equal parts.",
    "÷ divides the first input by the second.",
    g([num("a", 100, 40, 40), num("b", 4, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 100, 40, 40),
        num("b", 4, 40, 120),
        op("m", "div", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e05",
    "The rest",
    "Make the Out show what is left of 17 after whole 5s are removed.",
    "The mod node is the rest of a division: 17 mod 5 is 2.",
    g([num("a", 17, 40, 40), num("b", 5, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 17, 40, 40),
        num("b", 5, 40, 120),
        op("m", "mod", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e06",
    "The smaller",
    "Make the Out show the smaller of 8 and 3.",
    "min passes whichever input is smaller.",
    g([num("a", 8, 40, 40), num("b", 3, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 8, 40, 40),
        num("b", 3, 40, 120),
        op("m", "min", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e07",
    "The larger",
    "Make the Out show the larger of 8 and 3.",
    "max passes whichever input is larger.",
    g([num("a", 8, 40, 40), num("b", 3, 40, 120), out("o", 640, 40)], []),
    g(
      [
        num("a", 8, 40, 40),
        num("b", 3, 40, 120),
        op("m", "max", 320, 40),
        out("o", 640, 40),
      ],
      [e("e1", "a", "m", 0), e("e2", "b", "m", 1), e("e3", "m", "o")],
    ),
  ),
  ex(
    "e08",
    "The middle",
    "Make the Out show the average of 9 and 4.",
    "First add them, then divide by 2. A node's output can feed two inputs — and two nodes can feed one.",
    g([num("a", 9, 40, 40), num("b", 4, 40, 120), out("o", 720, 40)], []),
    g(
      [
        num("a", 9, 40, 40),
        num("b", 4, 40, 120),
        num("two", 2, 40, 200),
        op("m", "add", 320, 40),
        op("d", "div", 560, 40),
        out("o", 720, 40),
      ],
      [
        e("e1", "a", "m", 0),
        e("e2", "b", "m", 1),
        e("e3", "m", "d", 0),
        e("e4", "two", "d", 1),
        e("e5", "d", "o"),
      ],
    ),
  ),
  ex(
    "e09",
    "Smallest of three",
    "Make the Out show the smallest of 8, 3 and 2.",
    "Two mins: the first takes 8 and 3, the second takes that answer and 2.",
    g(
      [
        num("a", 8, 40, 40),
        num("b", 3, 40, 120),
        num("c", 2, 40, 200),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        num("a", 8, 40, 40),
        num("b", 3, 40, 120),
        num("c", 2, 40, 200),
        op("m1", "min", 320, 40),
        op("m2", "min", 560, 40),
        out("o", 720, 40),
      ],
      [
        e("e1", "a", "m1", 0),
        e("e2", "b", "m1", 1),
        e("e3", "m1", "m2", 0),
        e("e4", "c", "m2", 1),
        e("e5", "m2", "o"),
      ],
    ),
  ),
  ex(
    "e10",
    "Largest of three",
    "Make the Out show the largest of 2, 9 and 5.",
    "Same trick as the smallest: two maxes, one after the other.",
    g(
      [
        num("a", 2, 40, 40),
        num("b", 9, 40, 120),
        num("c", 5, 40, 200),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        num("a", 2, 40, 40),
        num("b", 9, 40, 120),
        num("c", 5, 40, 200),
        op("m1", "max", 320, 40),
        op("m2", "max", 560, 40),
        out("o", 720, 40),
      ],
      [
        e("e1", "a", "m1", 0),
        e("e2", "b", "m1", 1),
        e("e3", "m1", "m2", 0),
        e("e4", "c", "m2", 1),
        e("e5", "m2", "o"),
      ],
    ),
  ),

  // ---- 11–15: a list into one number ----
  ex(
    "e11",
    "Add them up",
    "The list holds 1 2 3 4 5. Make the Out show their sum.",
    "A sum node takes a list and adds every item.",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("s", "sum", 400, 40),
        out("o", 640, 40),
      ],
      [e("e1", "l", "s"), e("e2", "s", "o")],
    ),
  ),
  ex(
    "e12",
    "Twice every item",
    "Double every item of 1 2 3 4 5, then add it all up.",
    "map calls a body on every item: give it (* x 2). Then sum.",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 720, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("m", "map", 240, 40, "(* x 2)"),
        op("s", "sum", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "s"), e("e3", "s", "o")],
    ),
  ),
  ex(
    "e13",
    "Count them",
    "The list holds five words. Make the Out show how many there are.",
    "Give map the body 1 — it answers 1 for every item. Sum adds the ones up.",
    g([listN("l", ["a", "b", "c", "d", "e"], 40, 40), out("o", 720, 40)], []),
    g(
      [
        listN("l", ["a", "b", "c", "d", "e"], 40, 40),
        op("m", "map", 240, 40, "1"),
        op("s", "sum", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "s"), e("e3", "s", "o")],
    ),
  ),
  ex(
    "e14",
    "Only the big ones",
    "From 1 5 3 4, add up only the items bigger than 2.",
    "filter keeps the items whose test is true: (> x 2). Then sum.",
    g([listN("l", [1, 5, 3, 4], 40, 40), out("o", 720, 40)], []),
    g(
      [
        listN("l", [1, 5, 3, 4], 40, 40),
        op("f", "filter", 240, 40, "(> x 2)"),
        op("s", "sum", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "s"), e("e3", "s", "o")],
    ),
  ),
  ex(
    "e15",
    "The squares",
    "Square every item of 1 2 3 4 5 and add the squares up.",
    "A body may use x twice: (* x x).",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 720, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("m", "map", 240, 40, "(* x x)"),
        op("s", "sum", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "s"), e("e3", "s", "o")],
    ),
  ),

  // ---- 16–20: a list out ----
  ex(
    "e16",
    "Twice, in a row",
    "Make the Out show 1 2 3 4 5 with every item doubled — the list itself, not a sum.",
    "map makes a new list: (* x 2) on every item. Link map straight into the Out.",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("m", "map", 400, 40, "(* x 2)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "o")],
    ),
  ),
  ex(
    "e17",
    "Keep the even ones",
    "From 1 2 3 4 keep only the even items.",
    "(= (% x 2) 0) is true exactly when x divides by 2 with nothing left over.",
    g([listN("l", [1, 2, 3, 4], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4], 40, 40),
        op("f", "filter", 400, 40, "(= (% x 2) 0)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "o")],
    ),
  ),
  ex(
    "e18",
    "Backwards",
    "Make the Out show 1 2 3 4 5 from the biggest down.",
    "sort takes an order over a and b. (- b a) says: b first when it is bigger.",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("s", "sort", 400, 40, "(- b a)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "s"), e("e2", "s", "o")],
    ),
  ),
  ex(
    "e19",
    "Squares in a row",
    "Make the Out show the squares of 1 2 3 4 5, in order.",
    "One map with (* x x), straight into the Out.",
    g([listN("l", [1, 2, 3, 4, 5], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2, 3, 4, 5], 40, 40),
        op("m", "map", 400, 40, "(* x x)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "o")],
    ),
  ),
  ex(
    "e20",
    "Find the a's",
    "From a b a c keep only the items that read a.",
    'Words compare too: (= x "a") is true for every a.',
    g([listN("l", ["a", "b", "a", "c"], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", ["a", "b", "a", "c"], 40, 40),
        op("f", "filter", 400, 40, '(= x "a")'),
        out("o", 640, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "o")],
    ),
  ),

  // ---- 21–25: flat and text ----
  ex(
    "e21",
    "Two of everything",
    "Turn 1 2 into 1 1 2 2.",
    "flatMap maps and flattens: a body of (list x x) gives every item twice.",
    g([listN("l", [1, 2], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 2], 40, 40),
        op("f", "flat", 400, 40, "(list x x)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "o")],
    ),
  ),
  ex(
    "e22",
    "Cut the words",
    'Turn the text a,b,c into the list "a" "b" "c".',
    "A split node cuts its text at the delimiter. Set its delimiter to a comma.",
    g([strN("t", "a,b,c", 40, 40), out("o", 640, 40)], []),
    g(
      [
        strN("t", "a,b,c", 40, 40),
        at("sp", "split", 400, 40, { delim: "," }),
        out("o", 640, 40),
      ],
      [e("e1", "t", "sp"), e("e2", "sp", "o")],
    ),
  ),
  ex(
    "e23",
    "Glue it back",
    "Turn a,b,c into a - b - c.",
    "Cut with split, then glue with join — set the separator to space-dash-space.",
    g([strN("t", "a,b,c", 40, 40), out("o", 800, 40)], []),
    g(
      [
        strN("t", "a,b,c", 40, 40),
        at("sp", "split", 240, 40, { delim: "," }),
        at("j", "join", 560, 40, { sep: " - " }),
        out("o", 800, 40),
      ],
      [e("e1", "t", "sp"), e("e2", "sp", "j"), e("e3", "j", "o")],
    ),
  ),
  ex(
    "e24",
    "The first three",
    "Turn hello into hel.",
    "slice takes a window: from 0, to 3 — three marks.",
    g([strN("t", "hello", 40, 40), out("o", 640, 40)], []),
    g(
      [
        strN("t", "hello", 40, 40),
        at("sl", "slice", 400, 40, { from: "0", to: "3" }),
        out("o", 640, 40),
      ],
      [e("e1", "t", "sl"), e("e2", "sl", "o")],
    ),
  ),
  ex(
    "e25",
    "After the third",
    "Turn hello into llo.",
    "slice again: from 2 on, and leave the To field empty to go to the end.",
    g([strN("t", "hello", 40, 40), out("o", 640, 40)], []),
    g(
      [
        strN("t", "hello", 40, 40),
        at("sl", "slice", 400, 40, { from: "2", to: "" }),
        out("o", 640, 40),
      ],
      [e("e1", "t", "sl"), e("e2", "sl", "o")],
    ),
  ),

  // ---- 26–30: functions ----
  ex(
    "e26",
    "Double it",
    "Build a function that doubles, and call it on 21.",
    "A Function node composes the body — (* x 2). A Call node applies it: the function into f, the 21 into a.",
    g([num("a", 21, 40, 40), out("o", 720, 40)], []),
    g(
      [
        num("a", 21, 40, 40),
        fnN("f", "(* x 2)", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "f", "c", 0), e("e2", "a", "c", 1), e("e3", "c", "o")],
    ),
  ),
  ex(
    "e27",
    "Two inputs",
    "Build a function that adds its two inputs, and call it on 2 and 3.",
    "Leave both of the function's inputs unwired — they become its arguments. The call takes it in f, then 2 in a and 3 in b.",
    g([num("a", 2, 40, 40), num("b", 3, 40, 120), out("o", 720, 40)], []),
    g(
      [
        num("a", 2, 40, 40),
        num("b", 3, 40, 120),
        fnN("f", "(+ x y)", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [
        e("e1", "f", "c", 0),
        e("e2", "a", "c", 1),
        e("e3", "b", "c", 2),
        e("e4", "c", "o"),
      ],
    ),
  ),
  ex(
    "e28",
    "A function that remembers",
    "Build a function that adds 10 — wire the 10 into it — then call it with 5.",
    "Whatever is wired into a function is fixed inside it. Leave y free: the call then needs only one argument.",
    g([num("ten", 10, 40, 40), num("a", 5, 40, 120), out("o", 720, 40)], []),
    g(
      [
        num("ten", 10, 40, 40),
        num("a", 5, 40, 120),
        fnN("f", "(+ x y)", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [
        e("e1", "ten", "f", 0),
        e("e2", "f", "c", 0),
        e("e3", "a", "c", 1),
        e("e4", "c", "o"),
      ],
    ),
  ),
  ex(
    "e29",
    "How far from zero",
    "Build a function that makes a number positive, and call it on −7.",
    "abs does it: the function's body is (abs x).",
    g([num("a", -7, 40, 40), out("o", 720, 40)], []),
    g(
      [
        num("a", -7, 40, 40),
        fnN("f", "(abs x)", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "f", "c", 0), e("e2", "a", "c", 1), e("e3", "c", "o")],
    ),
  ),
  ex(
    "e30",
    "Double, twice",
    "Double 3, then double the answer — with one function and two calls.",
    "One function's output can feed two calls. The second call takes the first call's answer as its argument.",
    g([num("a", 3, 40, 40), out("o", 860, 40)], []),
    g(
      [
        num("a", 3, 40, 40),
        fnN("f", "(* x 2)", 240, 40),
        op("c1", "call", 400, 40),
        op("c2", "call", 400, 160),
        out("o", 860, 40),
      ],
      [
        e("e1", "f", "c1", 0),
        e("e2", "a", "c1", 1),
        e("e3", "f", "c2", 0),
        e("e4", "c1", "c2", 1),
        e("e5", "c2", "o"),
      ],
    ),
  ),

  // ---- the deep compose: five functions, one inside another ----
  ex(
    "c01",
    "Five deep",
    "Compose a function five functions deep: each one calls the next and adds one — 2 comes out 7. On the third level three side functions wait — step into them and back: the crumbs follow the newest child.",
    "Wire a Function into a Call, double-click it to step inside, and put the next Function there. The ← and the crumbs walk out; a crumb leads back in, as deep as you left it.",
    g([num("a", 2, 40, 40), out("o", 640, 40)], []),
    g(
      [
        num("a", 2, 40, 40),
        fiveDeep,
        op("c0", "call", 400, 40),
        out("o", 560, 40),
      ],
      [e("w1", "f1", "c0", 0), e("w2", "a", "c0", 1), e("w3", "c0", "o")],
    ),
  ),

  // ---- 31–35: objects ----
  ex(
    "e31",
    "Read a field",
    "The object holds a name and an age. Make the Out show the age.",
    'A function with the body (get x "age") reads the age of whatever it is given. Call it on the object.',
    g(
      [
        objN(
          "o1",
          [
            ["name", "pio"],
            ["age", "33"],
          ],
          40,
          40,
        ),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        objN(
          "o1",
          [
            ["name", "pio"],
            ["age", "33"],
          ],
          40,
          40,
        ),
        fnN("f", '(get x "age")', 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "f", "c", 0), e("e2", "o1", "c", 1), e("e3", "c", "o")],
    ),
  ),
  ex(
    "e32",
    "Ages of everyone",
    "Three people, each an object. Make the Out show all three ages in a list.",
    'map walks the list; its body (get x "age") reads one age per person.',
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        op("m", "map", 400, 40, '(get x "age")'),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "o")],
    ),
  ),
  ex(
    "e33",
    "Count the grown-ups",
    "Of pio (33), ada (12) and kim (7) — count how many are older than 10.",
    'map can answer 1 or 0 per person: (if (> (get x "age") 10) 1 0). Sum the ones.',
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        op("m", "map", 400, 40, '(if (> (get x "age") 10) 1 0)'),
        op("s", "sum", 560, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "s"), e("e3", "s", "o")],
    ),
  ),
  ex(
    "e34",
    "Their names",
    "Make the Out read: pio, ada, kim",
    'map with (get x "name") makes a list of names. join glues them — set its separator to comma-space.',
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        out("o", 800, 40),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "pio", age: 33 },
            { name: "ada", age: 12 },
            { name: "kim", age: 7 },
          ],
          40,
          40,
        ),
        op("m", "map", 400, 40, '(get x "name")'),
        at("j", "join", 560, 40, { sep: ", " }),
        out("o", 800, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "j"), e("e3", "j", "o")],
    ),
  ),
  ex(
    "e35",
    "The bill",
    "Three things cost 20, 30 and 10. Make the Out show the total.",
    'map with (get x "price") pulls the prices out; sum adds them.',
    g(
      [
        listN(
          "l",
          [
            { name: "tea", price: 20 },
            { name: "cup", price: 30 },
            { name: "pot", price: 10 },
          ],
          40,
          40,
        ),
        out("o", 720, 40),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "tea", price: 20 },
            { name: "cup", price: 30 },
            { name: "pot", price: 10 },
          ],
          40,
          40,
        ),
        op("m", "map", 400, 40, '(get x "price")'),
        op("s", "sum", 560, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "m"), e("e2", "m", "s"), e("e3", "s", "o")],
    ),
  ),

  // ---- 36–40: the discount rules ----
  ex(
    "e36",
    "More than four",
    "An order of five things: count them, and show a discount of 10 when there are more than 4 — else 0.",
    "Count with map 1 and sum. A function of (> x 4) called on the count says true or false; an if picks 10 or 0.",
    g([listN("l", [3, 8, 5, 2, 7], 40, 40), out("o", 860, 40)], []),
    g(
      [
        listN("l", [3, 8, 5, 2, 7], 40, 40),
        op("m", "map", 240, 40, "1"),
        op("s", "sum", 400, 40),
        fnN("f", "(> x 4)", 240, 160),
        op("c", "call", 560, 160),
        num("ten", 10, 40, 280),
        num("zero", 0, 40, 360),
        op("i", "if", 720, 160),
        out("o", 860, 40),
      ],
      [
        e("e1", "l", "m"),
        e("e2", "m", "s"),
        e("e3", "f", "c", 0),
        e("e4", "s", "c", 1),
        e("e5", "c", "i", 0),
        e("e6", "ten", "i", 1),
        e("e7", "zero", "i", 2),
        e("e8", "i", "o"),
      ],
    ),
  ),
  ex(
    "e37",
    "The VIP discount",
    "The customer reads vip. Show a discount of 50 when the text is vip — else 0.",
    'The function asks (= x "vip"); the if turns that into 50 or 0.',
    g([strN("t", "vip", 40, 40), out("o", 860, 40)], []),
    g(
      [
        strN("t", "vip", 40, 40),
        fnN("f", '(= x "vip")', 240, 40),
        op("c", "call", 400, 40),
        num("d", 50, 40, 160),
        num("zero", 0, 40, 240),
        op("i", "if", 560, 40),
        out("o", 860, 40),
      ],
      [
        e("e1", "f", "c", 0),
        e("e2", "t", "c", 1),
        e("e3", "c", "i", 0),
        e("e4", "d", "i", 1),
        e("e5", "zero", "i", 2),
        e("e6", "i", "o"),
      ],
    ),
  ),
  ex(
    "e38",
    "Six and more",
    "An order of six things (3 8 5 2 7 1): count them and show 20 when there are more than 5 — else 0.",
    "Same shape as before, one threshold up: (> x 5).",
    g([listN("l", [3, 8, 5, 2, 7, 1], 40, 40), out("o", 860, 40)], []),
    g(
      [
        listN("l", [3, 8, 5, 2, 7, 1], 40, 40),
        op("m", "map", 240, 40, "1"),
        op("s", "sum", 400, 40),
        fnN("f", "(> x 5)", 240, 160),
        op("c", "call", 560, 160),
        num("d", 20, 40, 280),
        num("zero", 0, 40, 360),
        op("i", "if", 720, 160),
        out("o", 860, 40),
      ],
      [
        e("e1", "l", "m"),
        e("e2", "m", "s"),
        e("e3", "f", "c", 0),
        e("e4", "s", "c", 1),
        e("e5", "c", "i", 0),
        e("e6", "d", "i", 1),
        e("e7", "zero", "i", 2),
        e("e8", "i", "o"),
      ],
    ),
  ),
  ex(
    "e39",
    "A half off, your way",
    "The order 10 20 30 totals 60. The discount is 50. Show what is left to pay: take the discount from 100, divide by 100, and multiply the total by that.",
    "sub takes 50 from 100; ÷ by 100 makes it a share; × the total. One hundred node can feed both places.",
    g(
      [
        listN("l", [10, 20, 30], 40, 40),
        num("d", 50, 40, 160),
        num("h", 100, 40, 240),
        out("o", 860, 40),
      ],
      [],
    ),
    g(
      [
        listN("l", [10, 20, 30], 40, 40),
        num("d", 50, 40, 160),
        num("h", 100, 40, 240),
        op("s", "sum", 240, 40),
        op("s1", "sub", 400, 160),
        op("d1", "div", 560, 160),
        op("m", "mul", 720, 80),
        out("o", 860, 40),
      ],
      [
        e("e1", "l", "s"),
        e("e2", "h", "s1", 0),
        e("e3", "d", "s1", 1),
        e("e4", "s1", "d1", 0),
        e("e5", "h", "d1", 1),
        e("e6", "d1", "m", 0),
        e("e7", "s", "m", 1),
        e("e8", "m", "o"),
      ],
    ),
  ),
  ex(
    "e40",
    "Food only",
    "Of the three things — two food, one toy — add up only what the food costs.",
    'filter keeps the objects whose (get x "cat") reads food. Then map the prices out and sum.',
    g(
      [
        listN(
          "l",
          [
            { name: "bread", cat: "food", price: 9 },
            { name: "blocks", cat: "toy", price: 20 },
            { name: "cheese", cat: "food", price: 8 },
          ],
          40,
          40,
        ),
        out("o", 860, 40),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "bread", cat: "food", price: 9 },
            { name: "blocks", cat: "toy", price: 20 },
            { name: "cheese", cat: "food", price: 8 },
          ],
          40,
          40,
        ),
        op("f", "filter", 400, 40, '(= (get x "cat") "food")'),
        op("m", "map", 560, 40, '(get x "price")'),
        op("s", "sum", 720, 40),
        out("o", 860, 40),
      ],
      [
        e("e1", "l", "f"),
        e("e2", "f", "m"),
        e("e3", "m", "s"),
        e("e4", "s", "o"),
      ],
    ),
  ),

  // ---- 41–50: capstones ----
  ex(
    "e41",
    "The average",
    "Of 2 4 6 8: show the sum divided by how many there are.",
    "Two chains from one list: sum gives the total; map 1 and sum give the count. ÷ joins them.",
    g([listN("l", [2, 4, 6, 8], 40, 40), out("o", 860, 40)], []),
    g(
      [
        listN("l", [2, 4, 6, 8], 40, 40),
        op("s", "sum", 240, 40),
        op("m", "map", 240, 160, "1"),
        op("c", "sum", 400, 160),
        op("d", "div", 560, 80),
        out("o", 860, 40),
      ],
      [
        e("e1", "l", "s"),
        e("e2", "l", "m"),
        e("e3", "m", "c"),
        e("e4", "s", "d", 0),
        e("e5", "c", "d", 1),
        e("e6", "d", "o"),
      ],
    ),
  ),
  ex(
    "e42",
    "The sign",
    "Show 1 for a positive number, −1 for a negative one. Try it on −5.",
    "A function of (> x 0) answers true or false; an if turns that into 1 or −1.",
    g([num("a", -5, 40, 40), out("o", 860, 40)], []),
    g(
      [
        num("a", -5, 40, 40),
        fnN("f", "(> x 0)", 240, 40),
        op("c", "call", 400, 40),
        num("p", 1, 40, 160),
        num("n", -1, 40, 240),
        op("i", "if", 560, 40),
        out("o", 860, 40),
      ],
      [
        e("e1", "f", "c", 0),
        e("e2", "a", "c", 1),
        e("e3", "c", "i", 0),
        e("e4", "p", "i", 1),
        e("e5", "n", "i", 2),
        e("e6", "i", "o"),
      ],
    ),
  ),
  ex(
    "e43",
    "Absolute value",
    "Build the abs yourself: a function that makes −5 into 5 and leaves 5 alone.",
    "The body asks: if x is positive, x; otherwise 0 − x. Write it with an if inside the function.",
    g([num("a", -5, 40, 40), out("o", 720, 40)], []),
    g(
      [
        num("a", -5, 40, 40),
        fnN("f", "(if (> x 0) x (- 0 x))", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "f", "c", 0), e("e2", "a", "c", 1), e("e3", "c", "o")],
    ),
  ),
  ex(
    "e44",
    "Keep it in range",
    "Build a function that never lets a number below 0 or above 10 through. Try it on 15.",
    "Nest them: (min (max x 0) 10) — max raises the floor, min lowers the ceiling.",
    g([num("a", 15, 40, 40), out("o", 720, 40)], []),
    g(
      [
        num("a", 15, 40, 40),
        fnN("f", "(min (max x 0) 10)", 240, 40),
        op("c", "call", 400, 40),
        out("o", 720, 40),
      ],
      [e("e1", "f", "c", 0), e("e2", "a", "c", 1), e("e3", "c", "o")],
    ),
  ),
  ex(
    "e45",
    "Multiples of three",
    "From 1 3 6 7 9 keep the items that divide by 3 exactly.",
    "(= (% x 3) 0) is the test: no rest after dividing by 3.",
    g([listN("l", [1, 3, 6, 7, 9], 40, 40), out("o", 640, 40)], []),
    g(
      [
        listN("l", [1, 3, 6, 7, 9], 40, 40),
        op("f", "filter", 400, 40, "(= (% x 3) 0)"),
        out("o", 640, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "o")],
    ),
  ),
  ex(
    "e46",
    "Count the letters",
    "How many a's are in banana? Split the word into letters and count.",
    'split with an empty delimiter cuts between every letter. map with (if (= x "a") 1 0), then sum.',
    g([strN("t", "banana", 40, 40), out("o", 860, 40)], []),
    g(
      [
        strN("t", "banana", 40, 40),
        at("sp", "split", 240, 40, { delim: "" }),
        op("m", "map", 400, 40, '(if (= x "a") 1 0)'),
        op("s", "sum", 560, 40),
        out("o", 860, 40),
      ],
      [
        e("e1", "t", "sp"),
        e("e2", "sp", "m"),
        e("e3", "m", "s"),
        e("e4", "s", "o"),
      ],
    ),
  ),
  ex(
    "e47",
    "The evens add up",
    "From 1 to 10, add up only the even numbers.",
    "filter with (= (% x 2) 0), then sum.",
    g(
      [listN("l", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 40, 40), out("o", 720, 40)],
      [],
    ),
    g(
      [
        listN("l", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 40, 40),
        op("f", "filter", 400, 40, "(= (% x 2) 0)"),
        op("s", "sum", 560, 40),
        out("o", 720, 40),
      ],
      [e("e1", "l", "f"), e("e2", "f", "s"), e("e3", "s", "o")],
    ),
  ),
  ex(
    "e48",
    "The second best",
    "Of 3 9 7, show only the second-largest.",
    "Sort biggest-first with (- b a), then slice: from 1, to 2 — one item.",
    g([listN("l", [3, 9, 7], 40, 40), out("o", 800, 40)], []),
    g(
      [
        listN("l", [3, 9, 7], 40, 40),
        op("s", "sort", 240, 40, "(- b a)"),
        at("sl", "slice", 560, 40, { from: "1", to: "2" }),
        out("o", 800, 40),
      ],
      [e("e1", "l", "s"), e("e2", "s", "sl"), e("e3", "sl", "o")],
    ),
  ),
  ex(
    "e49",
    "Prices in a row",
    "Put the prices 9 3 7 in order and glue them with < — like 3<7<9.",
    "sort sorts smallest-first on its own; join with the separator < makes the text.",
    g([listN("l", [9, 3, 7], 40, 40), out("o", 800, 40)], []),
    g(
      [
        listN("l", [9, 3, 7], 40, 40),
        op("s", "sort", 240, 40),
        at("j", "join", 560, 40, { sep: "<" }),
        out("o", 800, 40),
      ],
      [e("e1", "l", "s"), e("e2", "s", "j"), e("e3", "j", "o")],
    ),
  ),
  ex(
    "e50",
    "The whole order",
    "Four things cost 10, 20, 5 and 5. Show what the customer pays: 10% off when there are more than 3 things. Take the discount from 100, divide by 100, multiply the total by that.",
    "Two chains from the list of objects: map the prices and sum for the total; map 1 and sum for the count. The count drives (> x 3), the if makes it 10 or 0, and the three math nodes finish it.",
    g(
      [
        listN(
          "l",
          [
            { name: "tea", price: 10 },
            { name: "cup", price: 20 },
            { name: "pot", price: 5 },
            { name: "mug", price: 5 },
          ],
          40,
          40,
        ),
        out("o", 1000, 280),
      ],
      [],
    ),
    g(
      [
        listN(
          "l",
          [
            { name: "tea", price: 10 },
            { name: "cup", price: 20 },
            { name: "pot", price: 5 },
            { name: "mug", price: 5 },
          ],
          40,
          40,
        ),
        op("pm", "map", 240, 40, '(get x "price")'),
        op("tot", "sum", 400, 40),
        op("cm", "map", 240, 200, "1"),
        op("cnt", "sum", 400, 200),
        fnN("f", "(> x 3)", 240, 360),
        op("c", "call", 560, 200),
        num("ten", 10, 40, 360),
        num("zero", 0, 40, 440),
        op("i", "if", 720, 200),
        num("h", 100, 40, 520),
        op("s", "sub", 560, 360),
        op("d", "div", 720, 360),
        op("m", "mul", 860, 280),
        out("o", 1000, 280),
      ],
      [
        e("e1", "l", "pm"),
        e("e2", "pm", "tot"),
        e("e3", "l", "cm"),
        e("e4", "cm", "cnt"),
        e("e5", "f", "c", 0),
        e("e6", "cnt", "c", 1),
        e("e7", "c", "i", 0),
        e("e8", "ten", "i", 1),
        e("e9", "zero", "i", 2),
        e("e10", "h", "s", 0),
        e("e11", "i", "s", 1),
        e("e12", "s", "d", 0),
        e("e13", "h", "d", 1),
        e("e14", "d", "m", 0),
        e("e15", "tot", "m", 1),
        e("e16", "m", "o"),
      ],
    ),
  ),
];

/** the fifty base tasks, the deep compose, then the hundred algorithm tasks */
export const EXERCISES: Exercise[] = [...BASE_EXERCISES, ...ALGO_A, ...ALGO_B];

// ---- the checks: every exercise is tried on more than its one input ----

/** One check: the same graph, another input in its data node. The patch
    carries the kind with it — value is a number's, text a word's, items a
    list's, fields an object's. */
export interface ExCase {
  label: string;
  patch: Partial<GNode>;
}

/** The first value node of a graph: the one whose input the cases vary. */
const firstValue = (graph: Graph): GNode | undefined =>
  graph.nodes.find(
    (n) =>
      n.kind === "num" ||
      n.kind === "str" ||
      n.kind === "list" ||
      n.kind === "obj",
  );

/** Five or six inputs per exercise: as it is, then the twists around it. The
    reference answers each one, so only graphs that really work pass them all. */
export const casesOf = (ex: Exercise): ExCase[] => {
  const d = firstValue(ex.sol);
  if (!d) return [];
  if (d.kind === "num") {
    const v = d.value ?? 0;
    return [
      { label: "as it is", patch: { value: v } },
      { label: "one more", patch: { value: v + 1 } },
      { label: "twice", patch: { value: v * 2 } },
      { label: "zero", patch: { value: 0 } },
      { label: "flipped", patch: { value: -v } },
    ];
  }
  if (d.kind === "str") {
    const t = d.text ?? "";
    return [
      { label: "as it is", patch: { text: t } },
      { label: "twice", patch: { text: t + t } },
      { label: "empty", patch: { text: "" } },
      { label: "backwards", patch: { text: [...t].reverse().join("") } },
      { label: "one letter", patch: { text: t.slice(0, 1) } },
    ];
  }
  if (d.kind === "list") {
    const xs = d.items ?? [];
    return [
      { label: "as it is", patch: { items: xs } },
      { label: "backwards", patch: { items: [...xs].reverse() } },
      {
        label: "half",
        patch: { items: xs.slice(0, Math.ceil(xs.length / 2)) },
      },
      { label: "one box", patch: { items: xs.slice(0, 1) } },
      { label: "empty", patch: { items: [] } },
      { label: "twice", patch: { items: [...xs, ...xs] } },
    ];
  }
  const fields = d.fields ?? [];
  const twice = fields.map((f) => {
    const n = Number(f.v);
    return {
      k: f.k,
      v: f.v.trim() !== "" && Number.isFinite(n) ? String(n * 2) : f.v,
    };
  });
  return [
    { label: "as it is", patch: { fields } },
    { label: "numbers twice", patch: { fields: twice } },
  ];
};

/** The case's input goes into the first node of its kind: the data node,
    theirs or yours — the graphs share their shapes. */
export const applyCase = (nodes: GNode[], c: ExCase): GNode[] => {
  const kind: GNode["kind"] =
    c.patch.value !== undefined
      ? "num"
      : c.patch.text !== undefined
        ? "str"
        : c.patch.items
          ? "list"
          : "obj";
  let hit = false;
  return nodes.map((n) => {
    if (!hit && n.kind === kind) {
      hit = true;
      return { ...n, ...c.patch };
    }
    return n;
  });
};

/** What the first Out of a graph reads under a case, or what stopped it. */
export const readCase = (
  graph: Graph,
  c: ExCase,
): { val: string; err: string } => {
  const { vals, errs } = evaluate(applyCase(graph.nodes, c), graph.edges);
  const first = graph.nodes
    .filter((n) => n.kind === "out")
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))[0];
  if (!first) return { val: "", err: "no Out" };
  return errs[first.id]
    ? { val: "", err: errs[first.id]! }
    : { val: vals[first.id] ?? "", err: "" };
};
