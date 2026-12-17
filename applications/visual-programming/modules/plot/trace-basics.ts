// The five first demos: what a cell is, what a pointer is, what a swap is.
// Each one runs the real moves on the real data — the smallest possible
// pictures of the ideas every algorithm below is built from.

import { allMark, cells, type Demo, type Mark, type Step, vr } from "./demo.ts";

/** 1 — welcome: the sum sweep, the first loop most people ever write. */
export function welcome(): Demo {
  const a = [1, 2, 3, 4];
  const steps: Step[] = [
    {
      say: `a list of numbers — the sum walks it once, box by box`,
      cells: cells(a),
    },
  ];
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += a[i]!;
    steps.push({
      say: `${a[i]} joins — the sum is ${total}`,
      cells: cells(a, { [i]: "hot" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("sum", total)],
    });
  }
  steps.push({
    say: `the walk is done — 1 + 2 + 3 + 4 = ${total}`,
    cells: cells(a, allMark(a.length, "done")),
    vars: [vr("sum", total)],
  });
  return { name: "the sum sweep", steps };
}

/** 2 — compare and swap: the one move every sort is made of. */
export function compareSwap(): Demo {
  const a = [2, 1];
  const steps: Step[] = [
    {
      say: `two boxes, out of order — the whole art of sorting is this one move`,
      cells: cells(a),
    },
    {
      say: `compare: is 2 bigger than 1? yes`,
      cells: cells(a, { [0]: "cmp", [1]: "cmp" }),
      ptrs: [{ at: 0, label: "i" }],
    },
  ];
  [a[0], a[1]] = [a[1]!, a[0]!];
  steps.push({
    say: `swap: they trade places — [1 2] is ordered`,
    cells: cells(a, { [0]: "swap", [1]: "swap" }),
  });
  steps.push({
    say: `bubblesort, selection, insertion, quick — all repeat this move until nothing is out of order`,
    cells: cells(a, allMark(2, "done")),
  });
  return { name: "compare and swap", steps };
}

/** 3 — indices: a pointer is just a number that names a place. */
export function indices(): Demo {
  const a = [9, 4, 7];
  const steps: Step[] = [
    {
      say: `every box has a number: 0, 1, 2 — a pointer is a variable holding one`,
      cells: cells(a),
    },
  ];
  for (let i = 0; i < a.length; i++) {
    steps.push({
      say: `i = ${i} points at the box holding ${a[i]}`,
      cells: cells(a, { [i]: "hot" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("i", i), vr("a[i]", a[i]!)],
    });
  }
  steps.push({
    say: `algorithms move pointers, compare what they name, write where they point`,
    cells: cells(a, allMark(a.length, "done")),
  });
  return { name: "indices", steps };
}

/** 4 — in place or copy: change the list itself, or build a second one. */
export function inPlaceVsCopy(): Demo {
  const a = [3, 1, 2];
  const steps: Step[] = [
    {
      say: `two ways to work: swap inside the list, or grow a copy beside it`,
      cells: cells(a),
    },
  ];
  [a[0], a[1]] = [a[1]!, a[0]!];
  steps.push({
    say: `in place: a[0] and a[1] trade — the old order is gone`,
    cells: cells(a, { [0]: "swap", [1]: "swap" }),
  });
  const copy = [...a];
  steps.push({
    say: `a copy: same numbers, a different list — the original is safe`,
    cells: cells(a, allMark(a.length, "done")),
    aux: cells(copy),
    auxKey: "copy",
  });
  copy.push(9);
  steps.push({
    say: `the copy grows to ${copy.length} — the original stays ${a.length} long`,
    cells: cells(a, allMark(a.length, "done")),
    aux: cells(copy, { [copy.length - 1]: "hot" as Mark }),
    auxKey: "copy",
  });
  steps.push({
    say: `mergesort copies, quicksort works in place — both are on the menu below`,
    cells: cells(a),
    aux: cells(copy),
    auxKey: "copy",
  });
  return { name: "in place or copy", steps };
}

/** 5 — binary search: halve the world each time until the answer is all that is left. */
export function binarySearch(): Demo {
  const a = [1, 3, 5, 7, 9, 11];
  const want = 7;
  const steps: Step[] = [
    {
      say: `find ${want} in a sorted list — start with the whole range and halve it`,
      cells: cells(a),
    },
  ];
  let lo = 0;
  let hi = a.length - 1;
  for (;;) {
    const mid = Math.floor((lo + hi) / 2);
    const marks: Record<number, Mark> = {};
    for (let i = lo; i <= hi; i++) marks[i] = "cmp";
    marks[mid] = "pick";
    steps.push({
      say: `look at ${a[mid]} between ${a[lo]} and ${a[hi]} — ${want === a[mid] ? "that is the want" : want < a[mid] ? "the want is smaller — go left" : "the want is bigger — go right"}`,
      cells: cells(a, marks),
      ptrs: [
        { at: lo, label: "lo" },
        { at: mid, label: "mid" },
        { at: hi, label: "hi" },
      ],
    });
    if (a[mid] === want) {
      steps.push({
        say: `${want} sat at ${mid} — six boxes, two halvings`,
        cells: cells(a, { [mid]: "done" }),
      });
      break;
    }
    if (want < a[mid]!) hi = mid - 1;
    else lo = mid + 1;
  }
  return { name: "binary search", steps };
}
