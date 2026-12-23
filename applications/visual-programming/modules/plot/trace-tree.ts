// The trees, step by step. A tree here is plain data — a knot with a value and
// two hands, each maybe nothing — and every demo walks the real knot objects,
// taking a picture at each visit, compare and change.

import {
  cells,
  type Demo,
  type Dot,
  type Mark,
  type Step,
  vr,
} from "./demo.ts";

/** A knot of a binary tree: a value and two hands. */
interface BT {
  id: string;
  v: number;
  l: BT | null;
  r: BT | null;
}

/** A tree from its level order, gaps as null: [50, 30, 70, null, 40]. */
const fromLevel = (xs: (number | null)[]): BT | null => {
  const knots: (BT | null)[] = xs.map((v, i) =>
    v === null ? null : { id: `t${i}`, v, l: null, r: null },
  );
  knots.forEach((n, i) => {
    if (!n) return;
    n.l = knots[2 * i + 1] ?? null;
    n.r = knots[2 * i + 2] ?? null;
  });
  return knots[0] ?? null;
};

const knot = (
  id: string,
  v: number,
  l: BT | null = null,
  r: BT | null = null,
): BT => ({
  id,
  v,
  l,
  r,
});

/** Where every knot is drawn: in-order across, depth down. */
const layout = (t: BT | null): { nodes: Dot[]; edges: [string, string][] } => {
  const nodes: Dot[] = [];
  const edges: [string, string][] = [];
  let ix = 0;
  const walk = (n: BT | null, d: number): void => {
    if (!n) return;
    walk(n.l, d + 1);
    nodes.push({ id: n.id, s: String(n.v), x: 26 + ix * 38, y: 24 + d * 44 });
    ix++;
    walk(n.r, d + 1);
  };
  walk(t, 0);
  const hand = (n: BT | null): void => {
    if (!n) return;
    if (n.l) edges.push([n.id, n.l.id]);
    if (n.r) edges.push([n.id, n.r.id]);
    hand(n.l);
    hand(n.r);
  };
  hand(t);
  return { nodes, edges };
};

/** One picture of the tree: its knots marked, the chips and the output row. */
const snap = (
  t: BT | null,
  marks: Record<string, Mark>,
  say: string,
  vars: Step["vars"] = [],
  out?: Step["cells"],
): Step => {
  const { nodes, edges } = layout(t);
  return {
    say,
    vars,
    tree: { nodes: nodes.map((n) => ({ ...n, m: marks[n.id] })), edges },
    cells: out,
  };
};

const m = (id: string, mark: Mark): Record<string, Mark> => ({ [id]: mark });

/** The search walk a BST does for `v`: every knot it looks at, in order. */
const bstPath = (t: BT | null, v: number): BT[] => {
  const path: BT[] = [];
  let at = t;
  while (at) {
    path.push(at);
    at = v < at.v ? at.l : v > at.v ? at.r : null;
  }
  return path;
};

/** 1 — a search tree grows: every value slots in by small-left, big-right. */
export function bstInsert(vs: number[]): Demo {
  let t: BT | null = null;
  const steps: Step[] = [
    snap(t, {}, "an empty tree — the values arrive one by one"),
  ];
  let n = 0;
  const put = (root: BT | null, v: number, id: string): BT => {
    if (!root) {
      steps.push(snap(t, {}, `${v} falls into an empty place — a new leaf`));
      return knot(id, v);
    }
    steps.push(
      snap(
        t,
        m(root.id, "cmp"),
        `${v} against ${root.v}: ${v < root.v ? "smaller — left hand" : "bigger — right hand"}`,
      ),
    );
    if (v < root.v) root.l = put(root.l, v, `${id}l`);
    else root.r = put(root.r, v, `${id}r`);
    return root;
  };
  for (const v of vs) {
    t = put(t, v, `n${n++}`);
    steps.push(
      snap(
        t,
        m(pathOf(t, v).id, "done"),
        `${v} is in — small left, big right`,
        [vr("count", n)],
      ),
    );
  }
  steps.push(
    snap(
      t,
      {},
      `the tree holds ${n} values — a search costs its height, not its size`,
    ),
  );
  return { name: "bst insert", steps };
}

/** The knot a value sits at (the way the search would find it). */
const pathOf = (t: BT | null, v: number): BT => {
  let at = t!;
  while (at && at.v !== v) at = v < at.v ? at.l! : at.r!;
  return at!;
};

/** 2 — searching: at every knot one compare chooses a hand. */
export function bstSearch(t0: (number | null)[], want: number): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, `search for ${want} — small goes left, big goes right`, [
      vr("want", want),
    ]),
  ];
  let at = t;
  while (at) {
    if (want === at.v) {
      steps.push(
        snap(t, m(at.id, "done"), `${want} === ${at.v} — found it`, [
          vr("want", want),
        ]),
      );
      return { name: "bst search", steps };
    }
    const way = want < at.v ? "left" : "right";
    steps.push(
      snap(
        t,
        m(at.id, "cmp"),
        `${want} against ${at.v} — take the ${way} hand`,
        [vr("want", want)],
      ),
    );
    at = want < at.v ? at.l : at.r;
  }
  steps.push(
    snap(t, {}, `a nothing hand — ${want} is not in the tree`, [
      vr("want", want),
    ]),
  );
  return { name: "bst search", steps };
}

/** 3 — the smallest lives all the way down the left hand. */
export function bstMin(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "the smallest value: start at the top, keep going left"),
  ];
  let at = t!;
  while (at.l) {
    steps.push(
      snap(t, m(at.id, "cmp"), `${at.v} has a left hand — go left`, [
        vr("min so far", at.v),
      ]),
    );
    at = at.l!;
  }
  steps.push(
    snap(t, m(at.id, "done"), `no left hand — ${at.v} is the smallest`),
  );
  return { name: "bst min", steps };
}

/** 4 — the biggest lives all the way down the right hand. */
export function bstMax(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "the biggest value: start at the top, keep going right"),
  ];
  let at = t!;
  while (at.r) {
    steps.push(
      snap(t, m(at.id, "cmp"), `${at.v} has a right hand — go right`, [
        vr("max so far", at.v),
      ]),
    );
    at = at.r!;
  }
  steps.push(
    snap(t, m(at.id, "done"), `no right hand — ${at.v} is the biggest`),
  );
  return { name: "bst max", steps };
}

/** The three deep walks: the order a knot is *read* decides the tour. */
const tour = (
  t0: (number | null)[],
  way: "in" | "pre" | "post",
  title: string,
): Demo => {
  const t = fromLevel(t0);
  const steps: Step[] = [snap(t, {}, title)];
  const out: number[] = [];
  const seen: Record<string, Mark> = {};
  const walk = (n: BT | null): void => {
    if (!n) return;
    if (way === "pre") {
      out.push(n.v);
      seen[n.id] = "done";
      steps.push(
        snap(
          t,
          { ...seen },
          `read ${n.v} first, then both hands`,
          [vr("read", out.length)],
          cells(out),
        ),
      );
    } else {
      seen[n.id] = "cmp";
      steps.push(
        snap(
          t,
          { ...seen },
          `at ${n.v}${way === "in" ? " — left hand first" : " — both hands first"}`,
        ),
      );
    }
    walk(n.l);
    if (way === "in") {
      out.push(n.v);
      seen[n.id] = "done";
      steps.push(
        snap(
          t,
          { ...seen },
          `${n.v} between its hands — read it`,
          [vr("read", out.length)],
          cells(out),
        ),
      );
    }
    walk(n.r);
    if (way === "post") {
      out.push(n.v);
      seen[n.id] = "done";
      steps.push(
        snap(
          t,
          { ...seen },
          `both hands done — read ${n.v} last`,
          [vr("read", out.length)],
          cells(out),
        ),
      );
    }
  };
  walk(t);
  steps.push(
    snap(t, seen, `the tour is over: ${out.join(" ")}`, [], cells(out)),
  );
  return { name: title, steps };
};

/** 5 — in-order reads a search tree small to big. */
export const inorder = (t0: (number | null)[]): Demo =>
  tour(
    t0,
    "in",
    "in-order: left hand, the knot, right hand — a search tree reads sorted",
  );

/** 6 — pre-order reads the knot before its hands: a tree can be rebuilt from it. */
export const preorder = (t0: (number | null)[]): Demo =>
  tour(
    t0,
    "pre",
    "pre-order: the knot first, then its hands — the order a tree is copied down",
  );

/** 7 — post-order reads the knot after its hands: children before parents. */
export const postorder = (t0: (number | null)[]): Demo =>
  tour(
    t0,
    "post",
    "post-order: the hands first, the knot last — children freed before parents",
  );

/** 8 — level order: the queue makes the tour go row by row. */
export function levelOrder(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "level order — a queue: read one knot, enqueue its hands", [
      vr("queue", t ? String(t.v) : ""),
    ]),
  ];
  const out: number[] = [];
  const seen: Record<string, Mark> = {};
  const queue: BT[] = t ? [t] : [];
  while (queue.length) {
    const n = queue.shift()!;
    out.push(n.v);
    seen[n.id] = "done";
    if (n.l) queue.push(n.l);
    if (n.r) queue.push(n.r);
    steps.push(
      snap(
        t,
        { ...seen },
        `${n.v} is read — its hands wait in the queue`,
        [vr("queue", queue.map((q) => q.v).join(" ") || "—")],
        cells(out),
      ),
    );
  }
  steps.push(snap(t, seen, `row by row: ${out.join(" ")}`, [], cells(out)));
  return { name: "level order", steps };
}

/** 9 — depth: the longest way from the top down to a leaf. */
export function maxDepth(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "the depth: go down every way, keep the deepest count"),
  ];
  const seen: Record<string, Mark> = {};
  let best = 0;
  const walk = (n: BT | null, d: number): void => {
    if (!n) return;
    seen[n.id] = d > best ? "hot" : "cmp";
    best = Math.max(best, d);
    steps.push(
      snap(t, { ...seen }, `at ${n.v} — depth ${d}`, [
        vr("depth", d),
        vr("deepest", best),
      ]),
    );
    seen[n.id] = "done";
    walk(n.l, d + 1);
    walk(n.r, d + 1);
  };
  walk(t, 1);
  steps.push(snap(t, seen, `the deepest leaf sits ${best} steps down`));
  return { name: "max depth", steps };
}

/** 10 — the sum: every knot adds its value into the walk. */
export function treeSum(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "the sum of the tree: read it in order, adding as you go"),
  ];
  const seen: Record<string, Mark> = {};
  let total = 0;
  const walk = (n: BT | null): void => {
    if (!n) return;
    walk(n.l);
    total += n.v;
    seen[n.id] = "done";
    steps.push(
      snap(
        t,
        { ...seen },
        `${n.v} joins — the sum is ${total}`,
        [vr("sum", total)],
        cells([total]),
      ),
    );
    walk(n.r);
  };
  walk(t);
  steps.push(
    snap(
      t,
      seen,
      `every knot added: the sum is ${total}`,
      [vr("sum", total)],
      cells([total]),
    ),
  );
  return { name: "tree sum", steps };
}

/** 11 — leaves: knots with both hands empty. */
export function countLeaves(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [snap(t, {}, "count the leaves — knots with no hands")];
  const seen: Record<string, Mark> = {};
  let leaves = 0;
  const walk = (n: BT | null): void => {
    if (!n) return;
    walk(n.l);
    if (!n.l && !n.r) {
      leaves++;
      seen[n.id] = "pick";
      steps.push(
        snap(t, { ...seen }, `${n.v} has no hands — leaf number ${leaves}`, [
          vr("leaves", leaves),
        ]),
      );
    } else {
      seen[n.id] = "cmp";
      steps.push(snap(t, { ...seen }, `${n.v} has a hand — not a leaf`));
      seen[n.id] = "done";
    }
    walk(n.r);
  };
  walk(t);
  steps.push(snap(t, seen, `${leaves} leaves in all`, [vr("leaves", leaves)]));
  return { name: "count leaves", steps };
}

/** 12 — mirror: every knot swaps its hands, the tree flips. */
export function mirror(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, "mirror the tree — every knot swaps its hands"),
  ];
  const flip = (n: BT | null): void => {
    if (!n) return;
    [n.l, n.r] = [n.r, n.l];
    steps.push(snap(t, m(n.id, "swap"), `${n.v} swaps its hands`));
    flip(n.l);
    flip(n.r);
  };
  flip(t);
  steps.push(
    snap(
      t,
      allSeen(t),
      "flipped — what read sorted once now reads sorted the other way",
    ),
  );
  return { name: "mirror", steps };
}

const allSeen = (t: BT | null): Record<string, Mark> => {
  const out: Record<string, Mark> = {};
  const walk = (n: BT | null): void => {
    if (!n) return;
    out[n.id] = "done";
    walk(n.l);
    walk(n.r);
  };
  walk(t);
  return out;
};

/** 13 — a search tree is valid when every knot sits inside its window. */
export function validBst(t0: (number | null)[]): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(
      t,
      {},
      "is it a search tree? every knot must sit inside the window its parents set",
    ),
  ];
  const seen: Record<string, Mark> = {};
  let ok = true;
  const walk = (n: BT | null, lo: number, hi: number): boolean => {
    if (!n) return true;
    const inside = n.v > lo && n.v < hi;
    seen[n.id] = inside ? "done" : "swap";
    steps.push(
      snap(
        t,
        { ...seen },
        `${n.v} must be between ${lo} and ${hi}${inside ? " — it is" : " — it is not!"}`,
        [vr("window", `${lo}…${hi}`)],
      ),
    );
    if (!inside) return false;
    return walk(n.l, lo, n.v) && walk(n.r, n.v, hi);
  };
  ok = walk(t, -Infinity, Infinity);
  steps.push(
    snap(
      t,
      seen,
      ok
        ? "every knot inside its window — a true search tree"
        : "a knot broke its window — not a search tree",
    ),
  );
  return { name: "valid bst", steps };
}

/** 14 — the k-th smallest: an in-order tour, the count decides when to stop. */
export function kthSmallest(t0: (number | null)[], k: number): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, `the ${k}-th smallest: read in order, count, stop at ${k}`, [
      vr("k", k),
    ]),
  ];
  const seen: Record<string, Mark> = {};
  let count = 0;
  let answer = 0;
  const walk = (n: BT | null): void => {
    if (!n || count >= k) return;
    walk(n.l);
    if (count >= k) return;
    count++;
    if (count === k) {
      answer = n.v;
      seen[n.id] = "pick";
      steps.push(
        snap(
          t,
          { ...seen },
          `count ${count} — ${n.v} is the ${k}-th smallest`,
          [vr("count", count)],
          cells([answer]),
        ),
      );
      return;
    }
    seen[n.id] = "cmp";
    steps.push(
      snap(t, { ...seen }, `${n.v} is number ${count} — keep going`, [
        vr("count", count),
      ]),
    );
    walk(n.r);
  };
  walk(t);
  steps.push(
    snap(
      t,
      seen,
      `the ${k}-th smallest is ${answer}`,
      [vr("k", k)],
      cells([answer]),
    ),
  );
  return { name: "k-th smallest", steps };
}

/** 15 — the shared ancestor: two paths from the top split at the answer. */
export function lca(t0: (number | null)[], a: number, b: number): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(
      t,
      {},
      `the common ancestor of ${a} and ${b}: both walks start at the top`,
      [vr("a", a), vr("b", b)],
    ),
  ];
  const pathA = bstPath(t, a);
  const pathB = bstPath(t, b);
  const marks: Record<string, Mark> = {};
  for (const n of pathA) {
    marks[n.id] = "pick";
    steps.push(
      snap(t, { ...marks }, `the walk for ${a}: at ${n.v}`, [vr("a", a)]),
    );
  }
  for (const n of pathB) {
    if (marks[n.id] !== "pick") marks[n.id] = "hot";
    steps.push(
      snap(t, { ...marks }, `the walk for ${b}: at ${n.v}`, [vr("b", b)]),
    );
  }
  let at: BT | null = null;
  for (let i = 0; i < Math.min(pathA.length, pathB.length); i++) {
    if (pathA[i] !== pathB[i]) break;
    at = pathA[i]!;
  }
  if (at) {
    marks[at.id] = "done";
    steps.push(
      snap(
        t,
        marks,
        `the walks share ${at.v} last — it is the common ancestor`,
        [vr("lca", at.v)],
      ),
    );
  }
  return { name: "lowest common ancestor", steps };
}

/** 16 bonus within trees — a knot leaves: its successor takes its place. */
export function bstDelete(t0: (number | null)[], gone: number): Demo {
  const t = fromLevel(t0);
  const steps: Step[] = [
    snap(t, {}, `delete ${gone}: find it first`, [vr("gone", gone)]),
  ];
  const marks: Record<string, Mark> = {};
  const path = bstPath(t, gone);
  for (const n of path) {
    marks[n.id] = n.v === gone ? "swap" : "cmp";
    steps.push(
      snap(
        t,
        { ...marks },
        n.v === gone ? `${gone} — here it is` : `${gone} against ${n.v}`,
      ),
    );
  }
  const target = path[path.length - 1]!;
  if (target.l && target.r) {
    let next: BT = target.r;
    while (next.l) next = next.l;
    steps.push(
      snap(
        t,
        { ...marks, [next.id]: "pick" },
        `two hands — the successor is ${next.v}, the smallest of the right hand`,
      ),
    );
    target.v = next.v;
    target.r = (() => {
      const cut = (n: BT | null): BT | null => {
        if (!n) return null;
        if (!n.l && n.v === next.v) return n.r;
        n.l = cut(n.l);
        if (n.r && n.r.v === next.v && !n.r.l && !n.r.r && n.r.id === next.id)
          n.r = null;
        return n;
      };
      return cut(target.r);
    })();
    marks[next.id] = "done";
    steps.push(snap(t, marks, `${next.v} moves up into the gone knot's place`));
  } else {
    const child = target.l ?? target.r;
    steps.push(
      snap(
        t,
        marks,
        child
          ? `one hand — the child takes the place`
          : `no hands — the leaf is simply cut`,
      ),
    );
    const parent = path.length > 1 ? path[path.length - 2]! : null;
    if (parent) {
      if (parent.l === target) parent.l = child;
      else parent.r = child;
    }
    steps.push(snap(t, { ...allSeen(t) }, `${gone} is out of the tree`));
  }
  return { name: "bst delete", steps };
}
