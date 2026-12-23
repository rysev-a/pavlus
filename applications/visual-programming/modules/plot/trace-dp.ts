// Dynamic programming, step by step: a table (or a row) that fills from the
// small questions up, every cell answered from the cells before it.

import { allMark, cells, type Demo, type Mark, type Step, vr } from "./demo.ts";

/** 1 — fibonacci, bottom up: each number is the two before it, added. */
export function fib(n: number): Demo {
  const dp: number[] = [0, 1];
  const steps: Step[] = [
    {
      say: "fibonacci from the bottom: 0 and 1 are given, the rest add their two left neighbours",
      cells: cells(dp),
    },
  ];
  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1]! + dp[i - 2]!;
    steps.push({
      say: `fib(${i}) = fib(${i - 1}) + fib(${i - 2}) = ${dp[i - 1]} + ${dp[i - 2]} = ${dp[i]}`,
      cells: cells(dp, { [i]: "hot", [i - 1]: "cmp", [i - 2]: "cmp" }),
      vars: [vr("i", i)],
    });
  }
  steps.push({
    say: `fib(${n}) is ${dp[n]}`,
    cells: cells(dp, allMark(n + 1, "done")),
  });
  return { name: "fibonacci", steps };
}

/** 2 — fibonacci with a memo: the table is a cache, a hit means no work. */
export function memoFib(n: number): Demo {
  const cache: (number | null)[] = new Array(n + 1).fill(null);
  const steps: Step[] = [
    {
      say: `fib(${n}) top down: the cache remembers every answer the walk ever gave`,
      cells: cells(cache.map((v) => (v === null ? "·" : String(v)))),
    },
  ];
  let ticks = 0;
  const fib = (i: number): number => {
    ticks++;
    if (i <= 1) return i;
    if (cache[i] !== null) {
      steps.push({
        say: `fib(${i}) is already in the cache: ${cache[i]} — no work again`,
        cells: cells(
          cache.map((v) => (v === null ? "·" : String(v))),
          { [i]: "done" },
        ),
        vars: [vr("calls", ticks)],
      });
      return cache[i]!;
    }
    const v = fib(i - 1) + fib(i - 2);
    cache[i] = v;
    steps.push({
      say: `fib(${i}) = ${v} lands in the cache`,
      cells: cells(
        cache.map((c) => (c === null ? "·" : String(c))),
        { [i]: "hot" },
      ),
      vars: [vr("calls", ticks)],
    });
    return v;
  };
  fib(n);
  steps.push({
    say: `fib(${n}) = ${cache[n]} — computed once, read many times`,
    cells: cells(
      cache.map((v) => (v === null ? "·" : String(v))),
      allMark(n + 1, "done"),
    ),
    vars: [vr("calls", ticks)],
  });
  return { name: "memoized fibonacci", steps };
}

/** 3 — climb the stairs: one or two steps at a time; the ways add up. */
export function climbStairs(n: number): Demo {
  const dp: number[] = [1, 1];
  const steps: Step[] = [
    {
      say: `the stairs of ${n}: from the ground there is 1 way, from step 1 also 1`,
      cells: cells(dp),
    },
  ];
  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1]! + dp[i - 2]!;
    steps.push({
      say: `step ${i}: come from ${i - 1} or ${i - 2} — ${dp[i - 1]} + ${dp[i - 2]} = ${dp[i]} ways`,
      cells: cells(dp, { [i]: "hot", [i - 1]: "cmp", [i - 2]: "cmp" }),
    });
  }
  steps.push({
    say: `${dp[n]} ways up ${n} steps`,
    cells: cells(dp, allMark(n + 1, "done")),
  });
  return { name: "climbing stairs", steps };
}

/** 4 — the fewest coins that make the amount. */
export function coinMin(coins: number[], amount: number): Demo {
  const dp: (number | null)[] = new Array(amount + 1).fill(null);
  dp[0] = 0;
  const show = (marks?: Record<number, Mark>): Step["cells"] =>
    cells(
      dp.map((v) => (v === null ? "·" : String(v))),
      marks,
    );
  const steps: Step[] = [
    {
      say: `the fewest coins for ${amount} from [${coins.join(" ")}]: zero coins make zero`,
      cells: show(),
    },
  ];
  for (let a = 1; a <= amount; a++)
    for (const c of coins) {
      if (a - c < 0 || dp[a - c] === null) continue;
      const through = dp[a - c]! + 1;
      if (dp[a] === null || through < dp[a]!) {
        dp[a] = through;
        steps.push({
          say: `amount ${a}: a coin of ${c} over amount ${a - c} — ${through} coin${through === 1 ? "" : "s"}`,
          cells: show({ [a]: "hot", [a - c]: "cmp" }),
          vars: [vr("coin", c)],
        });
      }
    }
  steps.push({
    say:
      dp[amount] === null
        ? `${amount} cannot be made from these coins`
        : `the fewest coins for ${amount}: ${dp[amount]}`,
    cells: show(allMark(amount + 1, "done")),
  });
  return { name: "coin change", steps };
}

/** 5 — how many ways the coins can make the amount. */
export function coinWays(coins: number[], amount: number): Demo {
  const dp = new Array(amount + 1).fill(0);
  dp[0] = 1;
  const steps: Step[] = [
    {
      say: `the ways to make ${amount} from [${coins.join(" ")}]: one way to make nothing`,
      cells: cells(dp),
    },
  ];
  for (const c of coins) {
    for (let a = c; a <= amount; a++) {
      dp[a] += dp[a - c]!;
      steps.push({
        say: `coin ${c}: amount ${a} gains ${dp[a - c]} way${dp[a - c] === 1 ? "" : "s"} — now ${dp[a]}`,
        cells: cells(dp, { [a]: "hot", [a - c]: "cmp" }),
        vars: [vr("coin", c)],
      });
    }
  }
  steps.push({
    say: `${dp[amount]} ways to make ${amount}`,
    cells: cells(dp, allMark(amount + 1, "done")),
  });
  return { name: "coin ways", steps };
}

/** 6 — the longest increasing run you can pick (not necessarily neighbours). */
export function lis(xs: number[]): Demo {
  const dp = xs.map(() => 1);
  const steps: Step[] = [
    {
      say: `the longest increasing subsequence of [${xs.join(" ")}]: each place starts as a run of itself`,
      cells: cells(dp),
    },
  ];
  for (let i = 1; i < xs.length; i++)
    for (let j = 0; j < i; j++)
      if (xs[j]! < xs[i]! && dp[j]! + 1 > dp[i]!) {
        dp[i] = dp[j]! + 1;
        steps.push({
          say: `${xs[i]} grows on ${xs[j]}: a run of ${dp[i]}`,
          cells: cells(dp, { [i]: "hot", [j]: "cmp" }),
          vars: [vr("at", i)],
        });
      }
  const best = Math.max(...dp);
  steps.push({
    say: `the longest run has ${best} values`,
    cells: cells(dp, allMark(dp.length, "done")),
    vars: [vr("best", best)],
  });
  return { name: "longest increasing run", steps };
}

/** 7 — the longest shared tale of two words (LCS), cell by cell. */
export function lcs(a: string, b: string): Demo {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );
  const draw = (marks?: [number, number][]): Step => {
    const hot = new Set(marks?.map(([r, c]) => `${r}:${c}`));
    return {
      say: "",
      grid: {
        head: ["·", ...[...b]],
        rows: dp.map((row, r) =>
          row.map((v, c) => ({
            s: r === 0 || c === 0 ? String(v) : String(v),
            m: hot.has(`${r}:${c}`) ? ("hot" as Mark) : undefined,
          })),
        ),
      },
      vars: [vr("a", a), vr("b", b)],
    };
  };
  const steps: Step[] = [
    {
      ...draw(),
      say: `the longest shared tale of "${a}" and "${b}" — the empty corner starts at zero`,
    },
  ];
  for (let r = 1; r <= a.length; r++)
    for (let c = 1; c <= b.length; c++) {
      if (a[r - 1] === b[c - 1]) {
        dp[r]![c] = dp[r - 1]![c - 1]! + 1;
        steps.push({
          ...draw([[r, c]]),
          say: `"${a[r - 1]}" meets "${b[c - 1]}" — the diagonal plus one: ${dp[r]![c]}`,
        });
      } else {
        dp[r]![c] = Math.max(dp[r - 1]![c]!, dp[r]![c - 1]!);
        steps.push({
          ...draw([[r, c]]),
          say: `"${a[r - 1]}" misses "${b[c - 1]}" — the better of above ${dp[r - 1]![c]} and left ${dp[r]![c - 1]}: ${dp[r]![c]}`,
        });
      }
    }
  steps.push({
    ...draw(),
    say: `the bottom right corner: ${dp[a.length]![b.length]!} letters shared, in order`,
  });
  return { name: "longest common tale", steps };
}

/** 8 — edit distance: how many presses turn one word into another. */
export function editDistance(a: string, b: string): Demo {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );
  for (let r = 0; r <= a.length; r++) dp[r]![0] = r;
  for (let c = 0; c <= b.length; c++) dp[0]![c] = c;
  const draw = (marks?: [number, number][]): Step => {
    const hot = new Set(marks?.map(([r, c]) => `${r}:${c}`));
    return {
      say: "",
      grid: {
        head: ["·", ...[...b]],
        rows: dp.map((row, r) =>
          row.map((v, c) => ({
            s: String(v),
            m: hot.has(`${r}:${c}`) ? ("hot" as Mark) : undefined,
          })),
        ),
      },
      vars: [vr("from", a), vr("to", b)],
    };
  };
  const steps: Step[] = [
    {
      ...draw(),
      say: `turning "${a}" into "${b}": the edge row and column are the all-insert and all-delete prices`,
    },
  ];
  for (let r = 1; r <= a.length; r++)
    for (let c = 1; c <= b.length; c++) {
      if (a[r - 1] === b[c - 1]) {
        dp[r]![c] = dp[r - 1]![c - 1]!;
        steps.push({
          ...draw([[r, c]]),
          say: `"${a[r - 1]}" already matches — the price rides the diagonal: ${dp[r]![c]}`,
        });
      } else {
        dp[r]![c] =
          1 + Math.min(dp[r - 1]![c - 1]!, dp[r - 1]![c]!, dp[r]![c - 1]!);
        steps.push({
          ...draw([[r, c]]),
          say: `swap, delete or insert — the cheapest of three plus one: ${dp[r]![c]}`,
        });
      }
    }
  steps.push({
    ...draw(),
    say: `"${a}" becomes "${b}" in ${dp[a.length]![b.length]!} presses`,
  });
  return { name: "edit distance", steps };
}

/** 9 — the knapsack: the best value that fits, weight by weight. */
export function knapsack(items: [number, number][], cap: number): Demo {
  const dp: number[][] = Array.from({ length: items.length + 1 }, () =>
    new Array(cap + 1).fill(0),
  );
  const draw = (
    hot?: [number, number],
    say = "",
    vars: Step["vars"] = [],
  ): Step => ({
    say,
    vars,
    grid: {
      head: Array.from({ length: cap + 1 }, (_, c) => String(c)),
      rows: dp.map((row, r) =>
        row.map((v, c) => ({
          s: String(v),
          m: hot && hot[0] === r && hot[1] === c ? ("hot" as Mark) : undefined,
        })),
      ),
    },
  });
  const steps: Step[] = [
    draw(
      undefined,
      `the knapsack of ${cap}: rows are things, columns are room — the best value that fits`,
    ),
  ];
  items.forEach(([w, v], i) => {
    for (let c = 0; c <= cap; c++) {
      dp[i + 1]![c] = dp[i]![c]!;
      if (w <= c) dp[i + 1]![c] = Math.max(dp[i]![c]!, dp[i]![c - w]! + v);
      if (c === cap || (w <= c && dp[i + 1]![c] !== dp[i]![c]))
        steps.push(
          draw(
            [i + 1, c],
            `the ${i + 1}th thing (weight ${w}, value ${v}) at room ${c}: ${dp[i + 1]![c]}`,
            [vr("room", c)],
          ),
        );
    }
    steps.push(
      draw(
        [i + 1, cap],
        `with the ${i + 1}th thing decided, the best at full room is ${dp[i + 1]![cap]}`,
      ),
    );
  });
  steps.push(
    draw(
      undefined,
      `the best value that fits in ${cap}: ${dp[items.length]![cap]}`,
    ),
  );
  return { name: "knapsack", steps };
}

/** 10 — subset sum: can some of these numbers add to the target? */
export function subsetSum(xs: number[], target: number): Demo {
  const dp: boolean[][] = Array.from({ length: xs.length + 1 }, () =>
    new Array(target + 1).fill(false),
  );
  dp[0]![0] = true;
  const draw = (hot?: [number, number], say = ""): Step => ({
    say,
    grid: {
      head: Array.from({ length: target + 1 }, (_, c) => String(c)),
      rows: dp.map((row, r) =>
        row.map((v, c) => ({
          s: v ? "✓" : "·",
          m: hot && hot[0] === r && hot[1] === c ? ("hot" as Mark) : undefined,
        })),
      ),
    },
    vars: [vr("target", target)],
  });
  const steps: Step[] = [
    draw(
      undefined,
      `can some of [${xs.join(" ")}] make ${target}? zero numbers make zero — yes`,
    ),
  ];
  xs.forEach((x, i) => {
    for (let c = 0; c <= target; c++) {
      dp[i + 1]![c] = dp[i]![c] || (c >= x && dp[i]![c - x]!);
      if (dp[i + 1]![c] && !dp[i]![c])
        steps.push(
          draw([i + 1, c], `${c} becomes makeable once ${x} may join`),
        );
    }
    steps.push(
      draw(
        [i + 1, target],
        `after ${x}: is ${target} makeable? ${dp[i + 1]![target] ? "yes" : "not yet"}`,
      ),
    );
  });
  steps.push(
    draw(
      undefined,
      dp[xs.length]![target]
        ? `${target} can be made — the ✓ column says how far the sums reached`
        : `${target} cannot be made from these`,
    ),
  );
  return { name: "subset sum", steps };
}

/** 11 — unique paths: a walker goes only right and down; every cell adds two ways. */
export function uniquePaths(rows: number, cols: number): Demo {
  const dp: number[][] = Array.from({ length: rows }, () =>
    new Array(cols).fill(1),
  );
  const draw = (hot?: [number, number], say = ""): Step => ({
    say,
    grid: {
      head: [],
      rows: dp.map((row, r) =>
        row.map((v, c) => ({
          s: String(v),
          m: hot && hot[0] === r && hot[1] === c ? ("hot" as Mark) : undefined,
        })),
      ),
    },
  });
  const steps: Step[] = [
    draw(
      undefined,
      `${rows}×${cols} grid: the top row and left column have one way each`,
    ),
  ];
  for (let r = 1; r < rows; r++)
    for (let c = 1; c < cols; c++) {
      dp[r]![c] = dp[r - 1]![c]! + dp[r]![c - 1]!;
      steps.push(
        draw(
          [r, c],
          `cell (${r},${c}): from above ${dp[r - 1]![c]} plus from left ${dp[r]![c - 1]} = ${dp[r]![c]}`,
        ),
      );
    }
  steps.push(draw(undefined, `${dp[rows - 1]![cols - 1]} ways to cross`));
  return { name: "unique paths", steps };
}

/** 12 — the cheapest way across a weighted grid. */
export function minPathSum(grid0: number[][]): Demo {
  const rows = grid0.length;
  const cols = grid0[0]!.length;
  const dp: number[][] = grid0.map((row) => [...row]);
  const draw = (hot?: [number, number], say = ""): Step => ({
    say,
    grid: {
      head: [],
      rows: dp.map((row, r) =>
        row.map((v, c) => ({
          s: String(v),
          m: hot && hot[0] === r && hot[1] === c ? ("hot" as Mark) : undefined,
        })),
      ),
    },
  });
  const steps: Step[] = [
    draw(
      undefined,
      "the cheapest crossing: the first row and column can only come one way",
    ),
  ];
  for (let c = 1; c < cols; c++) dp[0]![c]! += dp[0]![c - 1]!;
  for (let r = 1; r < rows; r++) dp[r]![0]! += dp[r - 1]![0]!;
  for (let r = 1; r < rows; r++)
    for (let c = 1; c < cols; c++) {
      dp[r]![c]! += Math.min(dp[r - 1]![c]!, dp[r]![c - 1]!);
      steps.push(
        draw(
          [r, c],
          `cell (${r},${c}) costs ${grid0[r]![c]} plus the cheaper neighbour: ${dp[r]![c]}`,
        ),
      );
    }
  steps.push(
    draw(
      undefined,
      `the cheapest way to the bottom right: ${dp[rows - 1]![cols - 1]}`,
    ),
  );
  return { name: "min path sum", steps };
}

/** 13 — the house robber: never two neighbours; the best of rob or skip. */
export function houseRobber(houses: number[]): Demo {
  const dp: number[] = [];
  const steps: Step[] = [
    {
      say: `the street of ${houses.length} houses [${houses.join(" ")}]: robbing two neighbours wakes the street`,
      cells: [],
    },
  ];
  houses.forEach((v, i) => {
    const skip = i > 0 ? dp[i - 1]! : 0;
    const rob = (i > 1 ? dp[i - 2]! : 0) + v;
    dp[i] = Math.max(skip, rob);
    steps.push({
      say: `house ${i} holds ${v}: skip and keep ${skip}, or rob ${rob} — the better is ${dp[i]}`,
      cells: cells(dp, {
        [i]: "hot",
        ...(i > 0 ? { [i - 1]: "cmp" as Mark } : {}),
        ...(i > 1 ? { [i - 2]: "cmp" as Mark } : {}),
      }),
      vars: [vr("house", i)],
    });
  });
  steps.push({
    say: `the most that can be taken: ${dp[dp.length - 1]}`,
    cells: cells(dp, allMark(dp.length, "done")),
  });
  return { name: "house robber", steps };
}

/** 14 — Kadane's walk: the best run ending here, or a fresh start. */
export function kadane(xs: number[]): Demo {
  const steps: Step[] = [
    {
      say: `the strongest run of [${xs.join(" ")}]: keep the run while it helps, else start anew`,
      cells: cells(xs),
    },
  ];
  let cur = 0;
  let best = -Infinity;
  xs.forEach((x, i) => {
    cur = Math.max(x, cur + x);
    best = Math.max(best, cur);
    steps.push({
      say: `at ${x}: extend to ${cur}, best so far ${best}`,
      cells: cells(xs, { [i]: "hot" }),
      vars: [vr("run", cur), vr("best", best)],
    });
  });
  steps.push({
    say: `the strongest run sums to ${best}`,
    cells: cells(xs, allMark(xs.length, "done")),
    vars: [vr("best", best)],
  });
  return { name: "kadane", steps };
}

/** 15 — pascal's triangle: each row from the one above, one and the wings. */
export function pascal(row: number): Demo {
  const steps: Step[] = [
    { say: `pascal's triangle down to row ${row}`, cells: cells([1]) },
  ];
  let dp = [1];
  for (let r = 1; r <= row; r++) {
    const next = [1];
    for (let c = 1; c < r; c++) next.push(dp[c - 1]! + dp[c]!);
    next.push(1);
    dp = next;
    steps.push({
      say: `row ${r}: every inside number is the two above it, added`,
      cells: cells(dp, r === row ? allMark(dp.length, "done") : { [r]: "hot" }),
      vars: [vr("row", r)],
    });
  }
  steps.push({
    say: `row ${row} reads ${dp.join(" ")}`,
    cells: cells(dp, allMark(dp.length, "done")),
  });
  return { name: "pascal", steps };
}
