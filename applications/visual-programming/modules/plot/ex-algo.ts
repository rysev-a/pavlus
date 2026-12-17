// The algorithm exercises, first half: the five first steps, the eight sorts,
// the fifteen trees, the twenty graphs. Every one pairs a plot task with the
// moving demo of the algorithm it practices — watch the steps, then build the
// pipeline that answers the same kind of question.

import type { Demo } from "./demo.ts";
import {
  argN,
  avgT,
  type BuildStep,
  countEqT,
  countEvenT,
  countGtT,
  countLtT,
  countOddT,
  type Exercise,
  e,
  edgesT,
  ex,
  type FnSample,
  fnBlank,
  fnBody,
  g,
  lenT,
  listN,
  mapT,
  maxT,
  minT,
  num,
  op,
  out,
  sortT,
  sumGtT,
  sumT,
  type Task,
  takeSumT,
} from "./ex-kit.ts";
import {
  binarySearch,
  compareSwap,
  indices,
  inPlaceVsCopy,
  welcome,
} from "./trace-basics.ts";
import {
  bellman,
  bfs,
  bipartite,
  components,
  cycle,
  degrees,
  dfs,
  dfsStack,
  dijkstra,
  euler,
  flood,
  hasPath,
  islands,
  kruskal,
  mother,
  prim,
  topoKahn,
  transpose,
  unionFind,
  unweighted,
} from "./trace-graph.ts";
import {
  bubble,
  counting,
  heap,
  insertion,
  merge,
  quick,
  selection,
  shell,
} from "./trace-sort.ts";
import {
  bstDelete,
  bstInsert,
  bstMin,
  bstSearch,
  countLeaves,
  inorder,
  kthSmallest,
  lca,
  levelOrder,
  maxDepth,
  mirror,
  postorder,
  preorder,
  treeSum,
  validBst,
} from "./trace-tree.ts";

/** one exercise out of a task shape and its demo */
const a = (
  id: string,
  title: string,
  brief: string,
  hint: string,
  t: Task,
  demo: Demo,
  build?: BuildStep[],
  examples?: FnSample[],
): Exercise =>
  ex(id, title, brief, hint, t.start, t.sol, demo, build, examples);

/** One bubble pass, composed as a diagram: a fold over the list from an
    empty Array, whose step is a second Function — the swap. Two small
    functions wired together, no text lambda anywhere. */
const bubbleT = (items: number[]): Task => {
  const d = listN("d", items, 40, 40);
  // the pass: fold the list into a new one, the swap as the step
  const pf = fnBody(
    "pf",
    420,
    200,
    g(
      [
        argN("x", "x", 40, 60),
        listN("el", [], 40, 220),
        fnBody(
          "swf",
          260,
          220,
          g(
            [
              // In x is the sorted-so-far, In y the box being dealt
              argN("x", "x", 40, 60),
              argN("y", "y", 40, 340),
              num("one", 1, 40, 440),
              num("zero", 0, 40, 540),
              op("ln", "len", 220, 60),
              op("sb", "sub", 220, 200),
              op("it", "item", 400, 200),
              op("g1", "gt", 400, 340),
              op("g2", "gt", 220, 340),
              op("nd", "and", 560, 340),
              op("tk", "take", 580, 60),
              listN("l1", [], 740, 220),
              op("c1", "cat", 740, 60),
              listN("l2", [], 920, 340),
              op("c2", "cat", 920, 60),
              op("sw", "if", 1080, 60),
              out("r", 1240, 60),
            ],
            [
              e("s1", "x", "ln"),
              e("s2", "ln", "sb", 0),
              e("s3", "one", "sb", 1),
              e("s4", "x", "it", 0),
              e("s5", "sb", "it", 1),
              e("s6", "it", "g1", 0),
              e("s7", "y", "g1", 1),
              e("s8", "ln", "g2", 0),
              e("s9", "zero", "g2", 1),
              e("s10", "g2", "nd", 0),
              e("s11", "g1", "nd", 1),
              e("s12", "x", "tk", 0),
              e("s13", "sb", "tk", 1),
              e("s14", "y", "l1", 0),
              e("s15", "it", "l1", 1),
              e("s16", "tk", "c1", 0),
              e("s17", "l1", "c1", 1),
              e("s18", "y", "l2", 0),
              e("s19", "x", "c2", 0),
              e("s20", "l2", "c2", 1),
              e("s21", "nd", "sw", 0),
              e("s22", "c1", "sw", 1),
              e("s23", "c2", "sw", 2),
              e("s24", "sw", "r"),
            ],
          ),
          "the swap",
        ),
        op("fd", "fold", 460, 60),
        out("r", 660, 60),
      ],
      [
        e("p1", "x", "fd", 0),
        e("p2", "el", "fd", 1),
        e("p3", "swf", "fd", 2),
        e("p4", "fd", "r"),
      ],
    ),
    "one pass",
  );
  const ln = op("ln", "len", 40, 200);
  const rp = op("rp", "repeat", 660, 40);
  return {
    start: g([d, out("o", 880, 40)], []),
    sol: g(
      [d, ln, rp, pf, out("o", 880, 40)],
      [
        e("w1", "d", "rp", 0),
        e("w2", "d", "ln"),
        e("w3", "ln", "rp", 1),
        e("w4", "pf", "rp", 2),
        e("w5", "rp", "o"),
      ],
    ),
  };
};

/** Bubble sort, built the way it is thought: the small blocks first — len,
    the numbers, sub, item, gt, and, take, the Arrays, cat, if — then the
    swap out of them, then the pass out of the swap, then the repeat on top.
    Solution walks these one Next at a time instead of dropping the whole
    scheme; a step either places a block or draws its wires, never both —
    so every wire gets a step, and a line of why it is drawn. */
const bubbleBuild: BuildStep[] = [
  {
    add: [fnBlank("pf", "one pass", 420, 200)],
    why: "Bubble sort is one small pass done again and again. Start with the Function that will hold the pass.",
  },
  {
    enter: "pf",
    why: "Step inside. The board is a blank: two In blocks and an Out — the Function's shape.",
  },
  {
    remove: ["y"],
    why: "One pass takes just the list — the second In has no work here, so it goes.",
  },
  {
    add: [fnBlank("swf", "the swap", 260, 220)],
    why: "The pass repeats one tiny move — the swap. Give that move a Function of its own, then compose it from the simple blocks.",
  },
  {
    enter: "swf",
    why: "Inside the swap: In x is the list sorted so far, In y the box being dealt this step.",
  },
  {
    add: [op("ln", "len", 220, 60)],
    why: "len counts the boxes of acc — with it we can find the last one.",
  },
  {
    wires: [e("s1", "x", "ln")],
    why: "The wire feeds In x — the list being sorted — into len, so it can count its boxes.",
  },
  {
    add: [num("one", 1, 40, 440)],
    why: "A spare 1 — the last box sits one short of the length.",
  },
  {
    add: [num("zero", 0, 40, 540)],
    why: "A 0 — to ask whether the list has any boxes at all.",
  },
  {
    add: [op("sb", "sub", 220, 200)],
    why: "len − 1 is the place of the last box — counting from 0.",
  },
  {
    wires: [e("s2", "ln", "sb", 0), e("s3", "one", "sb", 1)],
    why: "len and the spare 1 flow into − — it answers the place of the last box.",
  },
  {
    add: [op("it", "item", 400, 200)],
    why: "item reads the box at that place — the last of acc, the one y must face.",
  },
  {
    wires: [e("s4", "x", "it", 0), e("s5", "sb", "it", 1)],
    why: "The list and the place flow into item — it lifts out the last box.",
  },
  {
    add: [op("g2", "gt", 220, 340)],
    why: "First guard: is there anything to compare? len > 0 says the list is not empty.",
  },
  {
    wires: [e("s8", "ln", "g2", 0), e("s9", "zero", "g2", 1)],
    why: "len and the 0 flow into > — the guard answers yes only when the list has boxes.",
  },
  {
    add: [op("g1", "gt", 400, 340)],
    why: "The swap itself: is the last box bigger than the one dealt? last > y.",
  },
  {
    wires: [e("s6", "it", "g1", 0), e("s7", "y", "g1", 1)],
    why: "The last box and the dealt y flow into the second > — this is the swap's question.",
  },
  {
    add: [op("nd", "and", 560, 340)],
    why: "Both questions yes — only then do the boxes trade places.",
  },
  {
    wires: [e("s10", "g2", "nd", 0), e("s11", "g1", "nd", 1)],
    why: "The two guards flow into and — it says yes only when both said yes.",
  },
  {
    add: [op("tk", "take", 580, 60)],
    why: "take keeps everything before the last place — the part that stays as it is.",
  },
  {
    wires: [e("s12", "x", "tk", 0), e("s13", "sb", "tk", 1)],
    why: "The list and the place flow into take — it holds back everything before the last box.",
  },
  {
    add: [listN("l1", [], 740, 220)],
    why: "An Array with y and the last box: the traded pair, small in front.",
  },
  {
    wires: [e("s14", "y", "l1", 0), e("s15", "it", "l1", 1)],
    why: "y flows into the first cell, the last box into the second — the pair, small in front.",
  },
  {
    add: [op("c1", "cat", 740, 60)],
    why: "cat glues the kept part and the pair — the list after the swap.",
  },
  {
    wires: [e("s16", "tk", "c1", 0), e("s17", "l1", "c1", 1)],
    why: "The kept part and the pair flow into cat — glued, they are the list after the swap.",
  },
  {
    add: [listN("l2", [], 920, 340)],
    why: "The other road: no trade, so an Array holding just y.",
  },
  {
    wires: [e("s18", "y", "l2", 0)],
    why: "y flows into the Array's cell — the box carried along when nothing trades.",
  },
  {
    add: [op("c2", "cat", 920, 60)],
    why: "cat appends y to the whole list — acc as it was, one box longer.",
  },
  {
    wires: [e("s19", "x", "c2", 0), e("s20", "l2", "c2", 1)],
    why: "The whole list and the lone y flow into this cat — the no-trade road answers.",
  },
  {
    add: [op("sw", "if", 1080, 60)],
    why: "The if picks: swap when both guards said yes, keep as it was when not.",
  },
  {
    wires: [
      e("s21", "nd", "sw", 0),
      e("s22", "c1", "sw", 1),
      e("s23", "c2", "sw", 2),
    ],
    why: "and's answer goes into the if first, then both roads — it picks the list the pass keeps.",
  },
  {
    wires: [e("s24", "sw", "r")],
    why: "The swap answers with the new list — its Out. The smallest Function of the whole sort is done.",
  },
  {
    exit: true,
    why: "The swap keeps its scheme. Back on the pass's board — now fold the list through it.",
  },
  {
    add: [listN("el", [], 40, 220)],
    why: "The pass folds acc from an empty Array — every box dealt in, one at a time.",
  },
  {
    add: [op("fd", "fold", 460, 60)],
    why: "fold is the pass itself: it deals every box of the list into the swap, one at a time.",
  },
  {
    wires: [
      e("p1", "x", "fd", 0),
      e("p2", "el", "fd", 1),
      e("p3", "swf", "fd", 2),
    ],
    why: "Three wires: the list In x, the empty Array as the first acc, and the swap as the step of the fold.",
  },
  {
    wires: [e("p4", "fd", "r")],
    why: "The pass answers with the folded list — one sweep done, the biggest value bubbled to the end.",
  },
  {
    exit: true,
    why: "One pass keeps its scheme. Back on the plot — now do it again and again.",
  },
  {
    add: [op("ln", "len", 40, 200)],
    why: "How many passes? A list of n boxes needs n — len counts them.",
  },
  {
    wires: [e("w2", "d", "ln")],
    why: "The data flows into len — it answers how many passes the sort needs.",
  },
  {
    add: [op("rp", "repeat", 660, 40)],
    why: "repeat runs the pass over the list, len times, feeding each answer back in.",
  },
  {
    wires: [
      e("w1", "d", "rp", 0),
      e("w3", "ln", "rp", 1),
      e("w4", "pf", "rp", 2),
    ],
    why: "The list, the count and one pass flow into repeat — it loops the pass until the list is sorted.",
  },
  {
    wires: [e("w5", "rp", "o")],
    why: "The sorted list reaches the Out. The whole algorithm stands — press Check.",
  },
];

/** Real numbers for the walkthrough: the pass on the exercise's own list, the
    swap on a list caught mid-pass (acc [1 4], the box 2 — it belongs before). */
const bubbleSamples: FnSample[] = [
  { fn: "pf", args: [[5, 1, 4, 2, 8]] },
  { fn: "swf", args: [[1, 4], 2] },
];

/** the canonical little tree: 8; 3, 10; 1, 6, ·, 14 */
const T1: (number | null)[] = [8, 3, 10, 1, 6, null, 14];
const T1V = [8, 3, 10, 1, 6, 14];

const ALGO_A: Exercise[] = [
  // ---- a01–a05: the first steps ----
  a(
    "a01",
    "The sum sweep",
    "The demo walks a list once, adding every box to the sum. The list 1 2 3 4 is yours: make the Out show 10.",
    "One sum node between the list and the Out — that is the whole walk, drawn as a wire.",
    sumT(listN("d", [1, 2, 3, 4], 40, 40)),
    welcome(),
  ),
  a(
    "a02",
    "Compare and swap",
    "The demo compares two boxes and swaps them into order. Put 2 and 1 in order — the Out should read the list, small to big.",
    "A sort node with no expression orders numbers small to big all by itself.",
    sortT(listN("d", [2, 1], 40, 40)),
    compareSwap(),
  ),
  a(
    "a03",
    "Indices",
    "The demo points at each box with i. Point the pipeline at the list 9 4 7: add every box the pointer names.",
    "The list feeds a sum node — the pointer's walk, folded into one wire.",
    sumT(listN("d", [9, 4, 7], 40, 40)),
    indices(),
  ),
  a(
    "a04",
    "In place or copy",
    "The demo swaps boxes in the list and grows a copy beside it. Double every number here — the original list stays, a new one comes out.",
    "A map node with (* x 2) makes the doubled copy.",
    mapT(listN("d", [3, 1, 2], 40, 40), "(* x 2)"),
    inPlaceVsCopy(),
  ),
  a(
    "a05",
    "Binary search",
    "The demo halves a sorted list until 7 is all that is left. Count how many numbers here are bigger than 5 — the Out should read 3.",
    "A filter with (> x 5) keeps the big ones; map 1 and sum count them.",
    countGtT(listN("d", [1, 3, 5, 7, 9, 11], 40, 40), 5),
    binarySearch(),
  ),

  // ---- a06–a13: the sorts ----
  a(
    "a06",
    "Bubble sort",
    "The demo lets big values bubble right, pass after pass. Build the real thing from small blocks: a Function that runs one pass — a fold over the list from an empty Array — its step another Function, the swap: when the last of acc is bigger than the box dealt, the two trade places. A repeat runs that pass as many times as the list is long. Order 5 1 4 2 8 small to big — the Out reads [1, 2, 4, 5, 8].",
    "Wire a Function into the repeat's f and double-click it to compose: In x is the list; a fold runs from an empty Array, its f a second Function — inside it In x is acc, In y the box dealt; len, 1 and − find the last place, item reads it, gt and and ask 'is it bigger?', take and cat with Arrays (wire y and the last into the Arrays) put y in front, the if picks. The ← takes you back out.",
    bubbleT([5, 1, 4, 2, 8]),
    bubble([5, 1, 4, 2, 8]),
    bubbleBuild,
    bubbleSamples,
  ),
  a(
    "a07",
    "Selection sort",
    "The demo picks the smallest of what is left, again and again. Find the smallest of 7 2 9 4 1 — the Out reads it alone.",
    "Sort small to big, slice the first box off (from 0 to 1), and join melts the one-box list into a number.",
    minT(listN("d", [7, 2, 9, 4, 1], 40, 40)),
    selection([7, 2, 9, 4, 1]),
  ),
  a(
    "a08",
    "Insertion sort",
    "The demo deals every card into the sorted left side. Find the biggest of 6 3 8 2 5 — the card dealt last into place.",
    "Sort with (- b a) so the biggest comes first, then slice 0 to 1 and join.",
    maxT(listN("d", [6, 3, 8, 2, 5], 40, 40)),
    insertion([6, 3, 8, 2, 5]),
  ),
  a(
    "a09",
    "Shell sort",
    "The demo sorts columns four apart, then two, then one. Finish the job: order 8 3 7 2 6 4 1 5 small to big.",
    "A bare sort node does it in one wire — the demo shows the passes it hides.",
    sortT(listN("d", [8, 3, 7, 2, 6, 4, 1, 5], 40, 40)),
    shell([8, 3, 7, 2, 6, 4, 1, 5]),
  ),
  a(
    "a10",
    "Merge sort",
    "The demo splits, sorts the halves, and zips them. Whatever the order, the total never moves: add up 4 7 2 9 1 6.",
    "The list feeds a sum node — sorting cannot change the sum.",
    sumT(listN("d", [4, 7, 2, 9, 1, 6], 40, 40)),
    merge([4, 7, 2, 9, 1, 6]),
  ),
  a(
    "a11",
    "Quick sort",
    "The demo splits the list around a pivot — smaller left, bigger right. Keep only what is bigger than 4 and count it: the answer is 3.",
    "A filter with (> x 4), then map 1 and sum to count what survived.",
    countGtT(listN("d", [7, 2, 8, 1, 5, 3], 40, 40), 4),
    quick([7, 2, 8, 1, 5, 3]),
  ),
  a(
    "a12",
    "Heap sort",
    "The demo turns the list into a heap and pours out the biggest, again and again. The middle of the story: the average of 4 9 2 8 1 6.",
    "Two sums — one of the list, one of map 1 — and a division gives the average.",
    avgT(listN("d", [4, 9, 2, 8, 1, 6], 40, 40)),
    heap([4, 9, 2, 8, 1, 6]),
  ),
  a(
    "a13",
    "Counting sort",
    "The demo counts how many of each value there are, then reads them back. How many 4s are in 4 2 1 4 2 0? The Out reads 2.",
    "A filter with (= x 4) keeps the 4s; map 1 and sum count them.",
    countEqT(listN("d", [4, 2, 1, 4, 2, 0], 40, 40), 4),
    counting([4, 2, 1, 4, 2, 0]),
  ),

  // ---- a14–a28: the trees ----
  a(
    "a14",
    "Growing a search tree",
    "The demo drops 8, 3, 10, 1, 6, 14, 4 into a tree, small left big right. Add the six values 8 3 10 1 6 14 — the tree's whole worth.",
    "The list of values feeds a sum node.",
    sumT(listN("d", T1V, 40, 40)),
    bstInsert([8, 3, 10, 1, 6, 14, 4]),
  ),
  a(
    "a15",
    "Searching the tree",
    "The demo walks 8 → 3 → 6 to find 6. Count how many of the tree's values are smaller than 8 — the Out reads 3.",
    "A filter with (< x 8), then map 1 and sum.",
    countLtT(listN("d", T1V, 40, 40), 8),
    bstSearch(T1, 6),
  ),
  a(
    "a16",
    "The smallest knot",
    "The demo walks left until it cannot — the smallest lives there. Make the pipeline find the smallest of 8 3 10 1 6 14.",
    "Sort small to big, slice 0 to 1, join.",
    minT(listN("d", T1V, 40, 40)),
    bstMin(T1),
  ),
  a(
    "a17",
    "In-order walk",
    "The demo reads left hand, knot, right hand — a search tree comes out sorted. Do the same to 8 3 10 1 6 14: the Out reads the list in order.",
    "A bare sort node is the in-order walk of the pipeline world.",
    sortT(listN("d", T1V, 40, 40)),
    inorder(T1),
  ),
  a(
    "a18",
    "Pre-order walk",
    "The demo reads the knot before its hands — the order a tree is written down. Find the biggest of 8 3 10 1 6 14.",
    "Sort with (- b a) and slice the first, then join.",
    maxT(listN("d", T1V, 40, 40)),
    preorder(T1),
  ),
  a(
    "a19",
    "Post-order walk",
    "The demo reads the hands before the knot — children first. Count the even values of the tree: 8, 10, 6 and 14 make 4.",
    "A filter with (= (% x 2) 0), then map 1 and sum.",
    countEvenT(listN("d", T1V, 40, 40)),
    postorder(T1),
  ),
  a(
    "a20",
    "Level order",
    "The demo reads the tree row by row with a queue. How many knots does the tree hold? The Out reads 6.",
    "Map 1 over the values and sum — that counts the boxes.",
    lenT(listN("d", T1V, 40, 40)),
    levelOrder(T1),
  ),
  a(
    "a21",
    "The depth",
    "The demo walks every way down, keeping the deepest count. Double every value 8 3 10 1 6 14 on the way.",
    "A map node with (* x 2).",
    mapT(listN("d", T1V, 40, 40), "(* x 2)"),
    maxDepth(T1),
  ),
  a(
    "a22",
    "The tree's sum",
    "The demo reads the tree in order, adding as it goes. Add the first three values 8 3 10 — the top of the walk.",
    "A slice from 0 to 3, then a sum.",
    takeSumT(listN("d", T1V, 40, 40), 3),
    treeSum(T1),
  ),
  a(
    "a23",
    "Counting leaves",
    "The demo counts knots with no hands. Count the values bigger than 5 — 8, 6, 10 and 14 make 4.",
    "A filter with (> x 5), then map 1 and sum.",
    countGtT(listN("d", T1V, 40, 40), 5),
    countLeaves(T1),
  ),
  a(
    "a24",
    "Mirroring",
    "The demo swaps every knot's hands. Mirror the values themselves: 8 3 10 1 6 14 becomes their negatives.",
    "A map node with (- 0 x) — zero takes away each value.",
    mapT(listN("d", T1V, 40, 40), "(- 0 x)"),
    mirror(T1),
  ),
  a(
    "a25",
    "Is it a search tree?",
    "The demo checks every knot sits in the window its parents set — one breaks the rule. Add up only the values bigger than 5: 8 + 6 + 10 + 14.",
    "A filter with (> x 5), then a sum — counting becomes adding.",
    sumGtT(listN("d", T1V, 40, 40), 5),
    validBst([8, 3, 10, 1, 9]),
  ),
  a(
    "a26",
    "The third smallest",
    "The demo reads in order and counts to k. Count the odd values of the tree — 3 and 1 make 2.",
    "A filter with (not (= (% x 2) 0)), then map 1 and sum.",
    countOddT(listN("d", T1V, 40, 40)),
    kthSmallest(T1, 3),
  ),
  a(
    "a27",
    "The common ancestor",
    "The demo walks from the top to 1 and to 14 — the walks share 8. Add up what is bigger than 7: 8 + 10 + 14.",
    "A filter with (> x 7), then a sum.",
    sumGtT(listN("d", T1V, 40, 40), 7),
    lca(T1, 1, 14),
  ),
  a(
    "a28",
    "Deleting a knot",
    "The demo finds 3, lifts its successor, and stitches the tree shut. Count the values bigger than 7 that stay: 8, 10, 14.",
    "A filter with (> x 7), then map 1 and sum.",
    countGtT(listN("d", T1V, 40, 40), 7),
    bstDelete(T1, 3),
  ),

  // ---- a29–a48: the graphs ----
  a(
    "a29",
    "Breadth first",
    "The demo walks a graph ring by ring with a queue. Each number below is a knot's arrows out — 2, 1, 1, 0. Add them: four arrows in all.",
    "The list feeds a sum node.",
    sumT(listN("d", [2, 1, 1, 0], 40, 40)),
    bfs({ A: ["B", "C"], B: ["D"], C: ["D"], D: [] }, "A"),
  ),
  a(
    "a30",
    "Depth first",
    "The demo goes deep before wide. Of the knots 1 2 1 1 0, count how many have at least one arrow out — the Out reads 4.",
    "A filter with (> x 0), then map 1 and sum.",
    countGtT(listN("d", [1, 2, 1, 1, 0], 40, 40), 0),
    dfs({ A: ["B"], B: ["C", "D"], C: ["E"], D: ["E"], E: [] }, "A"),
  ),
  a(
    "a31",
    "The explicit stack",
    "The demo carries a stack instead of calling itself. Find the busiest knot — the biggest of 2 1 1 1 0.",
    "Sort with (- b a), slice 0 to 1, join.",
    maxT(listN("d", [2, 1, 1, 1, 0], 40, 40)),
    dfsStack({ A: ["B", "E"], B: ["C"], C: ["D"], D: ["E"], E: [] }, "A"),
  ),
  a(
    "a32",
    "Is there a way?",
    "The demo walks from A hunting for D. How many knots does the graph hold? The list 1 1 1 0 has four.",
    "Map 1 over the list and sum — that counts the knots.",
    lenT(listN("d", [1, 1, 1, 0], 40, 40)),
    hasPath({ A: ["B"], B: ["C"], C: ["D"], D: [] }, "A", "D"),
  ),
  a(
    "a33",
    "Counting components",
    "The demo finds two islands, A–B and C–D. The wires of this graph, knot by knot: 1, 1, 1, 1. Wires come in pairs — halve the sum.",
    "A sum node feeds a division by 2.",
    edgesT(listN("d", [1, 1, 1, 1], 40, 40)),
    components({ A: ["B"], B: ["A"], C: ["D"], D: ["C"] }),
  ),
  a(
    "a34",
    "Finding a cycle",
    "The demo walks A → B → C and meets A again — a loop. Every knot here has one arrow out: 1, 1, 1. Count the odd ones — all three.",
    "A filter with (not (= (% x 2) 0)), then map 1 and sum.",
    countOddT(listN("d", [1, 1, 1], 40, 40)),
    cycle({ A: ["B"], B: ["C"], C: ["A"] }),
  ),
  a(
    "a35",
    "Topological order",
    "The demo takes what nothing points at, then crosses it off. The arrows out, knot by knot: 2, 1, 1, 0. Count the knots with exactly one.",
    "A filter with (= x 1), then map 1 and sum.",
    countEqT(listN("d", [2, 1, 1, 0], 40, 40), 1),
    topoKahn({ A: ["B", "C"], B: ["D"], C: ["D"], D: [] }, [
      "A",
      "B",
      "C",
      "D",
    ]),
  ),
  a(
    "a36",
    "Cheapest by rings",
    "The demo ripples outward from A, one ring per step. Add every arrow of the graph: 2 + 1 + 1 + 1 + 0.",
    "The list feeds a sum node.",
    sumT(listN("d", [2, 1, 1, 1, 0], 40, 40)),
    unweighted({ A: ["B", "C"], B: ["D"], C: ["D"], D: ["E"], E: [] }, "A"),
  ),
  a(
    "a37",
    "Dijkstra",
    "The demo fixes the nearest knot, then the next, distances settling like poured sand. Count the knots with three wires: B and C make 2.",
    "A filter with (= x 3), then map 1 and sum.",
    countEqT(listN("d", [2, 3, 3, 2], 40, 40), 3),
    dijkstra(
      ["A", "B", "C", "D"],
      [
        { a: "A", b: "B", w: 1 },
        { a: "A", b: "C", w: 4 },
        { a: "B", b: "C", w: 2 },
        { a: "B", b: "D", w: 5 },
        { a: "C", b: "D", w: 1 },
      ],
      "A",
    ),
  ),
  a(
    "a38",
    "Bellman–ford",
    "The demo relaxes every edge, pass after pass, even the negative ones. Add up the ends of every edge: 2 + 2 + 2 + 2.",
    "The list feeds a sum node.",
    sumT(listN("d", [2, 2, 2, 2], 40, 40)),
    bellman(
      ["A", "B", "C", "D"],
      [
        { a: "A", b: "B", w: 4 },
        { a: "A", b: "C", w: 2 },
        { a: "C", b: "B", w: -1 },
        { a: "B", b: "D", w: 3 },
        { a: "C", b: "D", w: 5 },
      ],
      "A",
    ),
  ),
  a(
    "a39",
    "Prim",
    "The demo grows a tree from A by the cheapest edge out. Six wires cross these knots — halve the sum 2 + 3 + 3 + 2 + 2.",
    "A sum node feeds a division by 2.",
    edgesT(listN("d", [2, 3, 3, 2, 2], 40, 40)),
    prim(
      ["A", "B", "C", "D", "E"],
      [
        { a: "A", b: "B", w: 2 },
        { a: "A", b: "C", w: 3 },
        { a: "B", b: "C", w: 1 },
        { a: "B", b: "D", w: 4 },
        { a: "C", b: "E", w: 5 },
        { a: "D", b: "E", w: 6 },
      ],
      "A",
    ),
  ),
  a(
    "a40",
    "Kruskal",
    "The demo takes edges small to big unless they close a loop. Find the busiest knot — the biggest of 3 2 3 2.",
    "Sort with (- b a), slice 0 to 1, join.",
    maxT(listN("d", [3, 2, 3, 2], 40, 40)),
    kruskal(
      ["A", "B", "C", "D"],
      [
        { a: "A", b: "B", w: 1 },
        { a: "B", b: "C", w: 2 },
        { a: "C", b: "D", w: 3 },
        { a: "A", b: "D", w: 4 },
        { a: "A", b: "C", w: 5 },
      ],
    ),
  ),
  a(
    "a41",
    "Union find",
    "The demo joins families until every knot knows its root. Count the knots with a single wire: A, C, D and E make 4.",
    "A filter with (= x 1), then map 1 and sum.",
    countEqT(listN("d", [1, 2, 1, 1, 1], 40, 40), 1),
    unionFind(
      ["A", "B", "C", "D", "E"],
      [
        ["A", "B"],
        ["B", "C"],
        ["D", "E"],
      ],
    ),
  ),
  a(
    "a42",
    "Two colours",
    "The demo paints neighbours back and forth, hunting for a clash. Count the knots with more than one wire — only A, with 2.",
    "A filter with (> x 1), then map 1 and sum.",
    countGtT(listN("d", [2, 1, 1, 1, 0], 40, 40), 1),
    bipartite({ A: ["B", "D"], B: ["C"], C: ["E"], D: ["E"], E: [] }, "A"),
  ),
  a(
    "a43",
    "Flood fill",
    "The demo pours colour from the corner until walls stop it. The walls, row by row: 1, 2, 0. Add them — three walls.",
    "The list feeds a sum node.",
    sumT(listN("d", [1, 2, 0], 40, 40)),
    flood(["..#.", ".##.", "...."], 0, 0),
  ),
  a(
    "a44",
    "Counting islands",
    "The demo sinks every island of land it finds — three here. Which row holds the most land? Land per row: 3, 1, 2, 2.",
    "Sort with (- b a), slice 0 to 1, join — the biggest row.",
    maxT(listN("d", [3, 1, 2, 2], 40, 40)),
    islands(["##.#", "#...", "..##", "..##"]),
  ),
  a(
    "a45",
    "Degrees",
    "The demo counts every knot's wires — five knots, two wires each. Check it: how many knots have exactly 2?",
    "A filter with (= x 2), then map 1 and sum.",
    countEqT(listN("d", [2, 2, 2, 2, 2], 40, 40), 2),
    degrees({
      A: ["B", "E"],
      B: ["A", "C"],
      C: ["B", "D"],
      D: ["C", "E"],
      E: ["D", "A"],
    }),
  ),
  a(
    "a46",
    "The euler walk",
    "The demo crosses every wire once — possible only when two knots (or none) have odd wire counts. Count the odd ones in 3 2 3 2: two.",
    "A filter with (not (= (% x 2) 0)), then map 1 and sum.",
    countOddT(listN("d", [3, 2, 3, 2], 40, 40)),
    euler(
      ["A", "B", "C", "D"],
      [
        { a: "A", b: "B", w: 1 },
        { a: "B", b: "C", w: 1 },
        { a: "C", b: "D", w: 1 },
        { a: "D", b: "A", w: 1 },
        { a: "A", b: "C", w: 1 },
      ],
      "A",
    ),
  ),
  a(
    "a47",
    "The mother knot",
    "The demo tries walks until the last one that reached everything. Count the knots no arrow reaches — the sink with 0: just one.",
    "A filter with (< x 1), then map 1 and sum.",
    countLtT(listN("d", [2, 1, 1, 0], 40, 40), 1),
    mother({ A: ["B", "C"], B: ["D"], C: ["D"], D: [] }),
  ),
  a(
    "a48",
    "The transpose",
    "The demo flips every arrow. How many knots does this little net hold? The list 1 1 0 has three.",
    "Map 1 over the list and sum.",
    lenT(listN("d", [1, 1, 0], 40, 40)),
    transpose({ A: ["B"], B: ["C"], C: [] }),
  ),
];

export { ALGO_A };
