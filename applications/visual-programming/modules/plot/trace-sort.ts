// The sorts, step by step. Every trace runs the real algorithm on the real
// data and takes a picture at each compare, swap and settle — so the player
// shows exactly how the order is made, one move at a time.

import { allMark, cells, type Demo, type Mark, type Step, vr } from "./demo.ts";

const done = (a: number[]): Step["cells"] =>
  cells(a, allMark(a.length, "done"));

/** The marks of a run [lo, hi) — a segment of the row lit one way. */
const span = (lo: number, hi: number, m: Mark): Record<number, Mark> => {
  const out: Record<number, Mark> = {};
  for (let i = lo; i < hi; i++) out[i] = m;
  return out;
};

/** Bubble: neighbours are compared, the bigger swims right, pass after pass. */
export function bubble(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `bubble sort on [${a.join(" ")}] — big values bubble to the right`,
      cells: cells(a),
    },
  ];
  for (let end = a.length - 1; end > 0; end--) {
    let moved = false;
    for (let i = 0; i < end; i++) {
      steps.push({
        say: `compare ${a[i]} and ${a[i + 1]}`,
        cells: cells(a, { [i]: "cmp", [i + 1]: "cmp" }),
        ptrs: [{ at: i, label: "i" }],
        vars: [vr("settled", a.length - 1 - end)],
      });
      if (a[i]! > a[i + 1]!) {
        [a[i], a[i + 1]] = [a[i + 1]!, a[i]!];
        moved = true;
        steps.push({
          say: `${a[i + 1]} is bigger — they swap`,
          cells: cells(a, { [i]: "swap", [i + 1]: "swap" }),
          ptrs: [{ at: i, label: "i" }],
        });
      }
    }
    steps.push({
      say: `the pass is over — ${a[end]} sits in its place`,
      cells: cells(a, span(end, a.length, "done")),
    });
    if (!moved) {
      steps.push({
        say: "a pass with no swaps — the order is done early",
        cells: done(a),
      });
      return { name: "bubble sort", steps };
    }
  }
  steps.push({ say: `every pass is run — [${a.join(" ")}]`, cells: done(a) });
  return { name: "bubble sort", steps };
}

/** Selection: find the smallest of what is left, put it in front. */
export function selection(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `selection sort on [${a.join(" ")}] — pick the smallest, move it forward`,
      cells: cells(a),
    },
  ];
  for (let i = 0; i < a.length - 1; i++) {
    let m = i;
    steps.push({
      say: `the smallest so far is ${a[m]} at ${m}`,
      cells: cells(a, { [m]: "pick" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("min", a[m]!)],
    });
    for (let j = i + 1; j < a.length; j++) {
      const mark: Record<number, Mark> = {
        [m]: "pick",
        [j]: "cmp",
        [i]: "hot",
      };
      steps.push({
        say: `is ${a[j]} smaller than ${a[m]}?`,
        cells: cells(a, mark),
        ptrs: [
          { at: i, label: "i" },
          { at: j, label: "j" },
        ],
      });
      if (a[j]! < a[m]!) {
        m = j;
        steps.push({
          say: `yes — the smallest is now ${a[m]} at ${m}`,
          cells: cells(a, { [m]: "pick", [i]: "hot" }),
          ptrs: [{ at: i, label: "i" }],
        });
      }
    }
    if (m !== i) {
      [a[i], a[m]] = [a[m]!, a[i]!];
      steps.push({
        say: `${a[i]} swaps into place ${i}`,
        cells: cells(a, { [i]: "swap", [m]: "swap" }),
      });
    }
    steps.push({
      say: `place ${i} holds ${a[i]} — it is settled`,
      cells: cells(a, { [i]: "done" }),
    });
  }
  steps.push({ say: `all places settled — [${a.join(" ")}]`, cells: done(a) });
  return { name: "selection sort", steps };
}

/** Insertion: take the next card, slide it left into the sorted part. */
export function insertion(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `insertion sort on [${a.join(" ")}] — each card slides into the sorted left side`,
      cells: cells(a),
    },
  ];
  for (let i = 1; i < a.length; i++) {
    const card = a[i]!;
    steps.push({
      say: `take ${card} from place ${i}`,
      cells: cells(a, { [i]: "pick" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("card", card)],
    });
    let j = i - 1;
    while (j >= 0 && a[j]! > card) {
      steps.push({
        say: `${a[j]} is bigger than ${card} — it moves right`,
        cells: cells(a, { [j]: "cmp", [j + 1]: "swap" }),
        ptrs: [{ at: j, label: "j" }],
      });
      a[j + 1] = a[j]!;
      j--;
    }
    a[j + 1] = card;
    steps.push({
      say: `${card} settles at place ${j + 1}`,
      cells: cells(a, { [j + 1]: "done" }),
      ptrs: [{ at: j + 1, label: "i" }],
    });
  }
  steps.push({ say: `every card dealt — [${a.join(" ")}]`, cells: done(a) });
  return { name: "insertion sort", steps };
}

/** Shell: insertion sort over widening steps — 4, then 2, then 1. */
export function shell(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `shell sort on [${a.join(" ")}] — insertion sort over a shrinking step`,
      cells: cells(a),
    },
  ];
  for (const gap of [4, 2, 1]) {
    steps.push({
      say: `a step of ${gap}: the columns ${gap} apart are sorted`,
      cells: cells(a),
      vars: [vr("gap", gap)],
    });
    for (let i = gap; i < a.length; i++) {
      const card = a[i]!;
      let j = i;
      while (j >= gap && a[j - gap]! > card) {
        steps.push({
          say: `${a[j - gap]} at ${j - gap} is bigger than ${card} — it steps right`,
          cells: cells(a, { [j - gap]: "cmp", [j]: "swap" }),
          vars: [vr("gap", gap), vr("card", card)],
        });
        a[j] = a[j - gap]!;
        j -= gap;
      }
      a[j] = card;
      steps.push({
        say: `${card} settles at ${j}`,
        cells: cells(a, { [j]: "done" }),
        vars: [vr("gap", gap)],
      });
    }
  }
  steps.push({
    say: `the step of 1 was the last — [${a.join(" ")}]`,
    cells: done(a),
  });
  return { name: "shell sort", steps };
}

/** Merge: halves are sorted, then the two sorted walks zip into one. */
export function merge(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `merge sort on [${a.join(" ")}] — split, sort the halves, zip them`,
      cells: cells(a),
    },
  ];
  const width = (n: number): void => {
    for (let lo = 0; lo + n < a.length; lo += 2 * n) {
      const mid = lo + n;
      const hi = Math.min(lo + 2 * n, a.length);
      const out: number[] = a.slice(0, lo);
      let i = lo;
      let j = mid;
      steps.push({
        say: `zip [${a.slice(lo, mid).join(" ")}] with [${a.slice(mid, hi).join(" ")}]`,
        cells: cells(a, { ...span(lo, hi, "cmp") }),
        aux: cells(out),
        auxKey: "zip",
      });
      while (i < mid && j < hi)
        if (a[i]! <= a[j]!) {
          out.push(a[i]!);
          i++;
        } else {
          out.push(a[j]!);
          j++;
        }
      while (i < mid) out.push(a[i++]!);
      while (j < hi) out.push(a[j++]!);
      for (let t = 0; t < hi - lo; t++) a[lo + t] = out[lo + t]!;
      steps.push({
        say: `the zip of [${a.slice(lo, hi).join(" ")}] is set in place`,
        cells: cells(a, span(lo, hi, "done")),
        aux: cells(out),
        auxKey: "zip",
      });
    }
  };
  width(1);
  steps.push({ say: "the pairs are ordered — now the fours", cells: cells(a) });
  width(2);
  steps.push({ say: "the runs grow — now the last zip", cells: cells(a) });
  width(4);
  steps.push({ say: `one sorted run — [${a.join(" ")}]`, cells: done(a) });
  return { name: "merge sort", steps };
}

/** Quick: a pivot is chosen, smaller goes left, bigger goes right. */
export function quick(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `quick sort on [${a.join(" ")}] — a pivot splits the run into small and big`,
      cells: cells(a),
    },
  ];
  const part = (lo: number, hi: number): number => {
    const pivot = a[hi]!;
    steps.push({
      say: `the pivot is ${pivot} (the last of ${lo}…${hi})`,
      cells: cells(a, { [hi]: "pick" }),
      vars: [vr("pivot", pivot)],
    });
    let i = lo;
    for (let j = lo; j < hi; j++) {
      steps.push({
        say: `is ${a[j]} smaller than ${pivot}?`,
        cells: cells(a, {
          [j]: "cmp",
          [hi]: "pick",
          ...(i !== j ? { [i]: "hot" } : {}),
        }),
        ptrs: [{ at: j, label: "j" }],
      });
      if (a[j]! < pivot) {
        if (i !== j) {
          [a[i], a[j]] = [a[j]!, a[i]!];
          steps.push({
            say: `yes — it swaps left to ${i}`,
            cells: cells(a, { [i]: "swap", [j]: "swap", [hi]: "pick" }),
          });
        }
        i++;
      }
    }
    if (i !== hi) {
      [a[i], a[hi]] = [a[hi]!, a[i]!];
      steps.push({
        say: `the pivot swaps to its final place ${i}`,
        cells: cells(a, { [i]: "swap", [hi]: "swap" }),
      });
    }
    steps.push({
      say: `${pivot} is settled — smaller left, bigger right`,
      cells: cells(a, { [i]: "done" }),
    });
    return i;
  };
  const sort = (lo: number, hi: number): void => {
    if (lo >= hi) return;
    const p = part(lo, hi);
    sort(lo, p - 1);
    sort(p + 1, hi);
  };
  sort(0, a.length - 1);
  steps.push({
    say: `every run is a single card — [${a.join(" ")}]`,
    cells: done(a),
  });
  return { name: "quick sort", steps };
}

/** Heap: the array becomes a heap, the biggest keeps moving to the back. */
export function heap(a0: number[]): Demo {
  const a = [...a0];
  const n = a.length;
  const steps: Step[] = [
    {
      say: `heap sort on [${a.join(" ")}] — the array becomes a heap, the biggest keeps moving to the back`,
      cells: cells(a),
    },
  ];
  const sift = (root: number, size: number): void => {
    let big = root;
    const l = 2 * root + 1;
    const r = 2 * root + 2;
    if (l < size && a[l]! > a[big]!) big = l;
    if (r < size && a[r]! > a[big]!) big = r;
    if (big !== root) {
      steps.push({
        say: `${a[big]} beats ${a[root]} at the top of this little heap`,
        cells: cells(a, { [root]: "cmp", [big]: "cmp" }),
        vars: [vr("heap", size)],
      });
      [a[root], a[big]] = [a[big]!, a[root]!];
      steps.push({
        say: `they swap — the bigger parent is on top now`,
        cells: cells(a, { [root]: "swap", [big]: "swap" }),
        vars: [vr("heap", size)],
      });
      sift(big, size);
    }
  };
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) sift(i, n);
  steps.push({
    say: "the heap is built — the biggest is first",
    cells: cells(a, { [0]: "done" }),
  });
  for (let end = n - 1; end > 0; end--) {
    [a[0], a[end]] = [a[end]!, a[0]!];
    steps.push({
      say: `the biggest ${a[end]} swaps to the back at ${end}`,
      cells: cells(a, { [0]: "swap", [end]: "done" }),
      vars: [vr("heap", end)],
    });
    sift(0, end);
  }
  steps.push({ say: `the heap is spent — [${a.join(" ")}]`, cells: done(a) });
  return { name: "heap sort", steps };
}

/** Counting: how many of each value there are, then the values back in order. */
export function counting(a0: number[]): Demo {
  const a = [...a0];
  const steps: Step[] = [
    {
      say: `counting sort on [${a.join(" ")}] — no compares: count each value, then read them back`,
      cells: cells(a),
    },
  ];
  const max = Math.max(...a);
  const count = new Array<number>(max + 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    count[a[i]!]++;
    steps.push({
      say: `one more ${a[i]} — its count is ${count[a[i]!]}`,
      cells: cells(a, { [i]: "cmp" }),
      aux: cells(count),
      auxKey: "counts",
      ptrs: [{ at: i, label: "i" }],
      auxPtrs: [{ at: a[i]!, label: "↑" }],
    });
  }
  steps.push({
    say: "the counts are in — read them back small to big",
    aux: cells(count, allMark(count.length, "done")),
    auxKey: "counts",
  });
  const out: number[] = [];
  for (let v = 0; v <= max; v++)
    for (let c = 0; c < count[v]!; c++) {
      out.push(v);
      steps.push({
        say: `${v} had ${count[v]} — it goes out`,
        aux: cells(count, allMark(count.length, "done")),
        auxKey: "counts",
        auxPtrs: [{ at: v, label: "↑" }],
        cells: cells(
          [...out, ...new Array<number>(a.length - out.length).fill(0)],
          allMark(out.length, "done"),
        ),
      });
    }
  steps.push({
    say: `read back in order — [${out.join(" ")}]`,
    cells: done(out),
  });
  return { name: "counting sort", steps };
}
