// The graphs, step by step. A graph is plain data again: knots with a place on
// the ring, and lists of neighbours. Every walk — the queue of BFS, the stack
// of DFS, the table of distances — is taken at a picture per move.

import {
  cells,
  type Demo,
  type Dot,
  type Mark,
  type Step,
  vr,
} from "./demo.ts";

/** A knot of the net: its word and its place on the ring. */
interface GN {
  id: string;
  s: string;
  x: number;
  y: number;
}

/** The knots of a net set round a ring, A first at the top. */
const ring = (ids: string[]): GN[] =>
  ids.map((id, i) => {
    const ang = (i / ids.length) * Math.PI * 2 - Math.PI / 2;
    return {
      id,
      s: id,
      x: Math.round(170 + Math.cos(ang) * 100),
      y: Math.round(96 + Math.sin(ang) * 74),
    };
  });

const flat = (adj: Record<string, string[]>): string[] =>
  [...new Set(Object.keys(adj).flatMap((k) => [k, ...adj[k]!]))].sort();

/** One picture of the net: knots marked, the chips and the output row. */
const snap = (
  adj: Record<string, string[]>,
  marks: Record<string, Mark>,
  say: string,
  vars: Step["vars"] = [],
  out?: Step["cells"],
): Step => {
  const ids = flat(adj);
  const nodes = ring(ids);
  const at = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set(Object.keys(marks).filter((k) => marks[k] === "done"));
  return {
    say,
    vars,
    net: {
      nodes: nodes.map((n) => ({ ...n, m: marks[n.id] })),
      edges: ids.flatMap((a) =>
        (adj[a] ?? []).map((b) => ({
          a,
          b,
          m: seen.has(a) && seen.has(b) ? ("done" as Mark) : undefined,
        })),
      ),
    },
    cells: out,
  };
};

const at2 = (s: string): number => s.charCodeAt(0) - 65;

/** 1 — breadth first: the queue reads the graph ring by ring. */
export function bfs(adj: Record<string, string[]>, start: string): Demo {
  const steps: Step[] = [
    snap(
      adj,
      {},
      `breadth first from ${start} — a queue: read one, enlist its neighbours`,
      [vr("queue", start)],
    ),
  ];
  const seen = new Set<string>([start]);
  const marks: Record<string, Mark> = {};
  const queue = [start];
  const order: number[] = [];
  while (queue.length) {
    const v = queue.shift()!;
    marks[v] = "done";
    order.push(at2(v) + 1);
    for (const w of adj[v] ?? [])
      if (!seen.has(w)) {
        seen.add(w);
        queue.push(w);
        steps.push(
          snap(
            adj,
            { ...marks },
            `${v} is read — ${w} waits in the queue`,
            [vr("queue", queue.join(" "))],
            cells(order),
          ),
        );
      }
    steps.push(
      snap(
        adj,
        { ...marks },
        `${v} is read${queue.length ? ` — the queue holds ${queue.join(" ")}` : " — the queue is empty"}`,
        [vr("queue", queue.join(" ") || "—")],
        cells(order),
      ),
    );
  }
  steps.push(
    snap(
      adj,
      marks,
      `the whole net read, nearest rings first: ${order.join(" ")}`,
      [],
      cells(order),
    ),
  );
  return { name: "bfs", steps };
}

/** 2 — depth first, the recursive walk: go deep, come back, go again. */
export function dfs(adj: Record<string, string[]>, start: string): Demo {
  const steps: Step[] = [
    snap(adj, {}, `depth first from ${start} — go deep before going wide`, [
      vr("at", start),
    ]),
  ];
  const marks: Record<string, Mark> = {};
  const order: number[] = [];
  const stack: string[] = [];
  const walk = (v: string, from: string): void => {
    marks[v] = "done";
    order.push(at2(v) + 1);
    stack.push(v);
    steps.push(
      snap(
        adj,
        { ...marks },
        `${v} is entered${from ? ` from ${from}` : ""} — try its first unvisited neighbour`,
        [vr("stack", stack.join(" "))],
        cells(order),
      ),
    );
    for (const w of adj[v] ?? []) if (!marks[w]) walk(w, v);
    stack.pop();
    steps.push(
      snap(
        adj,
        { ...marks },
        `${v} is finished — back out`,
        [vr("stack", stack.join(" ") || "—")],
        cells(order),
      ),
    );
  };
  walk(start, "");
  steps.push(
    snap(
      adj,
      marks,
      `deep first, then back: ${order.join(" ")}`,
      [],
      cells(order),
    ),
  );
  return { name: "dfs", steps };
}

/** 3 — depth first with an honest stack in the hand. */
export function dfsStack(adj: Record<string, string[]>, start: string): Demo {
  const steps: Step[] = [
    snap(adj, {}, `depth first with a stack: ${start} on top`, [
      vr("stack", start),
    ]),
  ];
  const marks: Record<string, Mark> = {};
  const stack = [start];
  const order: number[] = [];
  while (stack.length) {
    const v = stack.pop()!;
    if (marks[v]) continue;
    marks[v] = "done";
    order.push(at2(v) + 1);
    const fresh = (adj[v] ?? []).filter((w) => !marks[w]).reverse();
    stack.push(...fresh);
    steps.push(
      snap(
        adj,
        { ...marks },
        `${v} is read — its unvisited neighbours pile on`,
        [vr("stack", stack.join(" ") || "—")],
        cells(order),
      ),
    );
  }
  steps.push(
    snap(adj, marks, `the stack ran dry: ${order.join(" ")}`, [], cells(order)),
  );
  return { name: "dfs with a stack", steps };
}

/** 4 — is there a way from here to there: the queue stops when it lands. */
export function hasPath(
  adj: Record<string, string[]>,
  a: string,
  b: string,
): Demo {
  const steps: Step[] = [
    snap(
      adj,
      { [a]: "hot", [b]: "pick" },
      `is there a way from ${a} to ${b}? — walk from ${a} until ${b} turns up`,
      [vr("from", a), vr("to", b)],
    ),
  ];
  const marks: Record<string, Mark> = { [a]: "hot" };
  const queue = [a];
  let found = a === b;
  while (queue.length && !found) {
    const v = queue.shift()!;
    for (const w of adj[v] ?? []) {
      if (marks[w]) continue;
      marks[w] = w === b ? "done" : "hot";
      if (w === b) found = true;
      queue.push(w);
      steps.push(
        snap(
          adj,
          marks,
          `${v} reaches ${w}${found ? " — that is the one!" : ""}`,
          [vr("queue", queue.join(" "))],
        ),
      );
      if (found) break;
    }
  }
  steps.push(
    snap(
      adj,
      marks,
      found
        ? `a way exists — the walk touched ${b}`
        : `the walk ran out — no way from ${a} to ${b}`,
    ),
  );
  return { name: "has path", steps };
}

/** 5 — connected components: every untouched knot starts its own walk. */
export function components(adj: Record<string, string[]>): Demo {
  const ids = flat(adj);
  const steps: Step[] = [
    snap(
      adj,
      {},
      "the components: every knot not yet visited starts a walk of its own",
    ),
  ];
  const marks: Record<string, Mark> = {};
  let count = 0;
  for (const s of ids) {
    if (marks[s]) continue;
    count++;
    const queue = [s];
    marks[s] = "hot";
    while (queue.length) {
      const v = queue.shift()!;
      marks[v] = "done";
      for (const w of adj[v] ?? []) if (!marks[w]) queue.push(w);
    }
    steps.push(
      snap(
        adj,
        marks,
        `the walk from ${s} swept its whole component — number ${count}`,
        [vr("components", count)],
      ),
    );
  }
  steps.push(
    snap(adj, marks, `${count} components in this net`, [
      vr("components", count),
    ]),
  );
  return { name: "components", steps };
}

/** 6 — a cycle in a directed graph: a knot met while it is still on the stack. */
export function cycle(adj: Record<string, string[]>): Demo {
  const steps: Step[] = [
    snap(
      adj,
      {},
      "is there a loop? a knot met again while its walk is still open means a cycle",
    ),
  ];
  const marks: Record<string, Mark> = {};
  let verdict = "none";
  const walk = (v: string, path: string[]): boolean => {
    marks[v] = "hot";
    steps.push(
      snap(adj, marks, `${v} is open — its walk is on the stack`, [
        vr("open", path.concat(v).join(" → ")),
      ]),
    );
    for (const w of adj[v] ?? []) {
      if (marks[w] === "hot") {
        verdict = `${w} → … → ${v} → ${w}`;
        steps.push(
          snap(
            adj,
            marks,
            `${w} is open and seen again — the cycle ${verdict}`,
            [vr("cycle", verdict)],
          ),
        );
        return true;
      }
      if (!marks[w] && walk(w, path.concat(v))) return true;
    }
    marks[v] = "done";
    steps.push(snap(adj, marks, `${v} is closed — no cycle under it`));
    return false;
  };
  const ids = flat(adj);
  for (const s of ids) if (!marks[s] && walk(s, [])) break;
  steps.push(
    snap(
      adj,
      marks,
      verdict === "none"
        ? "every walk closed clean — no cycle"
        : `the cycle: ${verdict}`,
      [vr("cycle", verdict)],
    ),
  );
  return { name: "cycle detection", steps };
}

/** 7 — topological order by Kahn: take the knots with nothing pointing at them. */
export function topoKahn(
  adj: Record<string, string[]>,
  order0: string[],
): Demo {
  const steps: Step[] = [
    snap(
      adj,
      {},
      "topological order: take what nothing points at, then cross it off",
    ),
  ];
  const deg: Record<string, number> = {};
  for (const v of order0) deg[v] = 0;
  for (const v of order0)
    for (const w of adj[v] ?? []) deg[w] = (deg[w] ?? 0) + 1;
  const marks: Record<string, Mark> = {};
  const queue = order0.filter((v) => !deg[v]);
  const out: string[] = [];
  const row = (): number[] => order0.map((v) => deg[v] ?? 0);
  steps.push(
    snap(
      adj,
      {},
      `nothing points at ${queue.join(" ")} — they go first`,
      [vr("ready", queue.join(" "))],
      cells(row()),
    ),
  );
  while (queue.length) {
    const v = queue.shift()!;
    out.push(v);
    marks[v] = "done";
    for (const w of adj[v] ?? []) {
      deg[w]--;
      if (!deg[w]) queue.push(w);
    }
    steps.push(
      snap(
        adj,
        marks,
        `${v} is taken — crossing it lowers the counts of its neighbours`,
        [vr("order", out.join(" "))],
        cells(row()),
      ),
    );
  }
  steps.push(
    snap(
      adj,
      marks,
      out.length === order0.length
        ? `every knot taken: ${out.join(" ")}`
        : "the counts stuck above zero — a cycle stops the order",
      [vr("order", out.join(" "))],
      cells(row()),
    ),
  );
  return { name: "topological order", steps };
}

/** 8 — the shortest way out of an unweighted net: the rings of BFS are the distances. */
export function unweighted(adj: Record<string, string[]>, start: string): Demo {
  const ids = flat(adj);
  const steps: Step[] = [
    snap(
      adj,
      { [start]: "hot" },
      `the shortest way out of ${start}: every ring of the walk is one step further`,
      [vr("ring", 0)],
    ),
  ];
  const dist: Record<string, number> = { [start]: 0 };
  const marks: Record<string, Mark> = { [start]: "hot" };
  const row = (): number[] => ids.map((v) => dist[v] ?? -1);
  const queue = [start];
  while (queue.length) {
    const v = queue.shift()!;
    marks[v] = "done";
    for (const w of adj[v] ?? [])
      if (dist[w] === undefined) {
        dist[w] = dist[v]! + 1;
        queue.push(w);
        steps.push(
          snap(
            adj,
            { ...marks, [w]: "hot" },
            `${w} is reached through ${v} — ${dist[w]} step${dist[w] === 1 ? "" : "s"}`,
            [vr("ring", dist[w]!)],
            cells(row()),
          ),
        );
      }
  }
  steps.push(
    snap(
      adj,
      marks,
      `all distances from ${start}`,
      [vr("from", start)],
      cells(row()),
    ),
  );
  return { name: "shortest path", steps };
}

interface WEdge {
  a: string;
  b: string;
  w: number;
}

const snapW = (
  nodes: string[],
  edges: WEdge[],
  marks: Record<string, Mark>,
  dist: Record<string, number>,
  say: string,
  vars: Step["vars"] = [],
  hotEdge?: WEdge,
): Step => {
  const placed = ring(nodes);
  const at = new Map(placed.map((n) => [n.id, n]));
  const done = new Set(Object.keys(marks).filter((k) => marks[k] === "done"));
  return {
    say,
    vars,
    net: {
      nodes: placed.map((n) => ({ ...n, m: marks[n.id] })),
      edges: edges.map((e) => ({
        a: e.a,
        b: e.b,
        w: String(e.w),
        m:
          hotEdge &&
          ((hotEdge.a === e.a && hotEdge.b === e.b) ||
            (hotEdge.a === e.b && hotEdge.b === e.a))
            ? "cmp"
            : done.has(e.a) && done.has(e.b)
              ? "done"
              : undefined,
      })),
    },
    cells: cells(nodes.map((n) => dist[n] ?? "∞")),
  };
};

/** 9 — Dijkstra: always grow from the nearest knot not yet settled. */
export function dijkstra(nodes: string[], edges: WEdge[], start: string): Demo {
  const dist: Record<string, number> = { [start]: 0 };
  const marks: Record<string, Mark> = {};
  const steps: Step[] = [
    snapW(
      nodes,
      edges,
      { [start]: "hot" },
      dist,
      `dijkstra from ${start}: the nearest unsettled knot is safe to fix — its distance cannot shrink`,
      [vr("fixed", "—")],
    ),
  ];
  for (;;) {
    let pick: string | null = null;
    for (const v of nodes)
      if (
        !marks[v] &&
        dist[v] !== undefined &&
        (pick === null || dist[v]! < dist[pick]!)
      )
        pick = v;
    if (pick === null) break;
    marks[pick] = "done";
    steps.push(
      snapW(
        nodes,
        edges,
        marks,
        dist,
        `${pick} is the nearest unsettled — fix it at ${dist[pick]}`,
        [vr("fixed", `${marksFixed(marks)}`)],
      ),
    );
    for (const e of edges.filter((e) => e.a === pick || e.b === pick)) {
      const w = e.a === pick ? e.b : e.a;
      const through = dist[pick]! + e.w;
      if (dist[w] === undefined || through < dist[w]!) {
        dist[w] = through;
        steps.push(
          snapW(
            nodes,
            edges,
            marks,
            dist,
            `${w} is cheaper through ${pick}: ${through}`,
            [vr("via", `${pick}→${w}`)],
            e,
          ),
        );
      }
    }
  }
  steps.push(
    snapW(
      nodes,
      edges,
      marks,
      dist,
      "every knot fixed — the cheapest ways are in the table",
      [vr("fixed", "all")],
    ),
  );
  return { name: "dijkstra", steps };
}

const marksFixed = (marks: Record<string, Mark>): string =>
  Object.keys(marks)
    .filter((k) => marks[k] === "done")
    .join("") || "—";

/** 10 — Bellman–Ford: relax every edge, pass after pass, V−1 passes at most. */
export function bellman(nodes: string[], edges: WEdge[], start: string): Demo {
  const dist: Record<string, number> = { [start]: 0 };
  const steps: Step[] = [
    snapW(
      nodes,
      edges,
      { [start]: "hot" },
      dist,
      `bellman–ford from ${start}: relax every edge, pass after pass`,
      [vr("pass", 0)],
    ),
  ];
  for (let pass = 1; pass <= nodes.length - 1; pass++) {
    let changed = false;
    for (const e of edges) {
      if (dist[e.a] === undefined) continue;
      const through = dist[e.a]! + e.w;
      if (dist[e.b] === undefined || through < dist[e.b]!) {
        dist[e.b] = through;
        changed = true;
        steps.push(
          snapW(
            nodes,
            edges,
            { [e.b]: "hot" },
            dist,
            `pass ${pass}: ${e.a}→${e.b} lowers ${e.b} to ${through}`,
            [vr("pass", pass)],
            e,
          ),
        );
      }
    }
    steps.push(
      snapW(
        nodes,
        edges,
        {},
        dist,
        changed
          ? `pass ${pass} changed something — another pass may still help`
          : `pass ${pass} changed nothing — the table is final`,
        [vr("pass", pass)],
      ),
    );
    if (!changed) break;
  }
  return { name: "bellman–ford", steps };
}

/** 11 — Prim: grow one tree, always by the cheapest edge out of it. */
export function prim(nodes: string[], edges: WEdge[], start: string): Demo {
  const inTree: Record<string, Mark> = { [start]: "hot" };
  const taken: WEdge[] = [];
  let cost = 0;
  const steps: Step[] = [
    snapW(
      nodes,
      edges,
      inTree,
      {},
      `prim from ${start}: grow the tree by the cheapest edge that leads out of it`,
      [vr("cost", 0)],
    ),
  ];
  while (Object.keys(inTree).length < nodes.length) {
    let pick: WEdge | null = null;
    for (const e of edges)
      if ((inTree[e.a] && !inTree[e.b]) || (inTree[e.b] && !inTree[e.a]))
        if (!pick || e.w < pick.w) pick = e;
    if (!pick) break;
    taken.push(pick);
    cost += pick.w;
    const fresh = inTree[pick.a] ? pick.b : pick.a;
    inTree[fresh] = "done";
    inTree[pick.a] = "done";
    steps.push(
      snapW(
        nodes,
        edges,
        inTree,
        {},
        `${pick.a}—${pick.b} at ${pick.w} is the cheapest way out — ${fresh} joins, the tree costs ${cost}`,
        [vr("cost", cost)],
        pick,
      ),
    );
  }
  steps.push(
    snapW(nodes, edges, inTree, {}, `the tree spans the net for ${cost}`, [
      vr("cost", cost),
    ]),
  );
  return { name: "prim", steps };
}

/** 12 — Kruskal: take the edges small to big, skip the ones that close a loop. */
export function kruskal(nodes: string[], edges: WEdge[]): Demo {
  const sorted = [...edges].sort((x, y) => x.w - y.w);
  const parent: Record<string, string> = Object.fromEntries(
    nodes.map((v) => [v, v]),
  );
  const find = (v: string): string => {
    let at = v;
    while (parent[at] !== at) at = parent[at]!;
    return at;
  };
  const steps: Step[] = [
    {
      say: `kruskal: the edges come small to big — an edge is taken unless its ends already share a family`,
      cells: cells(nodes.map((v) => parent[v]!)),
      auxKey: "family of",
      aux: cells(nodes),
      vars: [vr("cost", 0)],
    },
  ];
  let cost = 0;
  const row = (): Step => ({
    say: "",
    cells: cells(nodes.map((v) => find(v))),
    aux: cells(nodes),
    auxKey: "knot",
  });
  for (const e of sorted) {
    const fa = find(e.a);
    const fb = find(e.b);
    if (fa === fb) {
      steps.push({
        ...row(),
        say: `${e.a}—${e.b} would close a loop — skipped`,
        vars: [vr("cost", cost)],
      });
      continue;
    }
    parent[fa] = fb;
    cost += e.w;
    steps.push({
      ...row(),
      say: `${e.a}—${e.b} at ${e.w} joins two families — taken, cost ${cost}`,
      vars: [vr("cost", cost)],
    });
  }
  steps.push({
    ...row(),
    say: `every family merged — the spanning tree costs ${cost}`,
    vars: [vr("cost", cost)],
  });
  return { name: "kruskal", steps };
}

/** 13 — union–find on its own: find with path shortening, join by family. */
export function unionFind(nodes: string[], pairs: [string, string][]): Demo {
  const parent: Record<string, string> = Object.fromEntries(
    nodes.map((v) => [v, v]),
  );
  const row = (say: string): Step => ({
    say,
    cells: cells(nodes.map((v) => parent[v]!)),
    aux: cells(nodes),
    auxKey: "knot of",
  });
  const steps: Step[] = [row("each knot is its own family to begin with")];
  const find = (v: string, say: string): string => {
    const chain: string[] = [];
    let at = v;
    while (parent[at] !== at) {
      chain.push(at);
      at = parent[at]!;
    }
    for (const c of chain) parent[c] = at;
    steps.push(
      row(
        `${say}: the family head of ${v} is ${at}${chain.length ? ` — the chain ${chain.join("→")} is shortened` : ""}`,
      ),
    );
    return at;
  };
  for (const [a, b] of pairs) {
    const fa = find(a, `before joining ${a}—${b}`);
    const fb = find(b, "");
    parent[fa] = fb;
    steps.push(row(`${a}'s family now answers to ${fb}`));
  }
  steps.push(row("every find is short — nearly nothing to climb"));
  return { name: "union–find", steps };
}

/** 14 — bipartite: two colours, neighbours never share one. */
export function bipartite(adj: Record<string, string[]>, start: string): Demo {
  const steps: Step[] = [
    snap(
      adj,
      { [start]: "hot" },
      `two colours from ${start}: a knot paints its neighbours the other colour`,
    ),
  ];
  const marks: Record<string, Mark> = { [start]: "hot" };
  const queue = [start];
  let bad = "";
  while (queue.length && !bad) {
    const v = queue.shift()!;
    for (const w of adj[v] ?? []) {
      if (marks[w]) {
        if (marks[w] === marks[v]) {
          bad = `${v} and ${w}`;
          steps.push(
            snap(
              adj,
              marks,
              `${v} and ${w} share a colour and an edge — not bipartite`,
            ),
          );
          break;
        }
        continue;
      }
      marks[w] = marks[v] === "hot" ? "done" : "hot";
      queue.push(w);
      steps.push(
        snap(
          adj,
          marks,
          `${v} paints ${w} ${marks[w] === "hot" ? "hot" : "settled"}`,
        ),
      );
    }
  }
  steps.push(
    snap(
      adj,
      marks,
      bad
        ? `the colouring broke at ${bad}`
        : "the whole net took two colours — bipartite",
    ),
  );
  return { name: "bipartite", steps };
}

/** 15 — flood fill: the colour spills over everything it can reach. */
export function flood(grid0: string[], r: number, c: number): Demo {
  const grid = grid0.map((row) => [...row]);
  const steps: Step[] = [
    {
      say: `flood fill from row ${r}, column ${c}: the colour spreads to every touching cell`,
      grid: {
        head: [],
        rows: grid.map((row) => cells(row.map((v) => (v === "#" ? "#" : "·")))),
      },
    },
  ];
  const paint = (y: number, x: number): void => {
    if (!grid[y] || !grid[y]![x] || grid[y]![x] !== ".") return;
    grid[y]![x] = "@";
    steps.push({
      say: `row ${y}, column ${x} takes the colour`,
      grid: {
        head: [],
        rows: grid.map((row) =>
          cells([...row].map((v) => (v === "#" ? "#" : v === "@" ? "@" : "·"))),
        ),
      },
    });
    paint(y - 1, x);
    paint(y + 1, x);
    paint(y, x - 1);
    paint(y, x + 1);
  };
  paint(r, c);
  steps.push({
    say: "everything the colour could reach is filled",
    grid: { head: [], rows: grid.map((row) => cells([...row])) },
  });
  return { name: "flood fill", steps };
}

/** 16 — the islands: every untouched land cell sinks its whole island. */
export function islands(grid0: string[]): Demo {
  const grid = grid0.map((row) => [...row]);
  const steps: Step[] = [
    {
      say: "the islands: land touching land is one island — sink each as it is found",
      grid: { head: [], rows: grid.map((row) => cells([...row])) },
    },
  ];
  let count = 0;
  const sink = (y: number, x: number): void => {
    if (!grid[y] || grid[y]![x] !== "#") return;
    grid[y]![x] = ".";
    steps.push({
      say: `row ${y}, column ${x} sinks`,
      grid: { head: [], rows: grid.map((row) => cells([...row])) },
      vars: [vr("islands", count)],
    });
    sink(y - 1, x);
    sink(y + 1, x);
    sink(y, x - 1);
    sink(y, x + 1);
  };
  grid.forEach((row, y) =>
    row.forEach((v, x) => {
      if (v === "#") {
        count++;
        steps.push({
          say: `new land at row ${y}, column ${x} — island number ${count}`,
          grid: { head: [], rows: grid.map((row) => cells([...row])) },
          vars: [vr("islands", count)],
        });
        sink(y, x);
      }
    }),
  );
  steps.push({
    say: `the water is clear: ${count} islands stood here`,
    grid: { head: [], rows: grid.map((row) => cells([...row])) },
    vars: [vr("islands", count)],
  });
  return { name: "islands", steps };
}

/** 17 — the degree of each knot: how many wires touch it. */
export function degrees(adj: Record<string, string[]>): Demo {
  const ids = flat(adj);
  const steps: Step[] = [
    snap(adj, {}, "the degree of each knot: count its wires"),
  ];
  const deg: Record<string, number> = {};
  for (const v of ids) {
    deg[v] = (adj[v] ?? []).length;
    steps.push(
      snap(
        adj,
        { [v]: "hot" },
        `${v} touches ${deg[v]} wire${deg[v] === 1 ? "" : "s"}`,
        [vr("at", v)],
        cells(ids.map((x) => deg[x] ?? 0)),
      ),
    );
  }
  steps.push(
    snap(
      adj,
      {},
      "the degree table is full — its total is twice the number of wires",
      [],
      cells(ids.map((x) => deg[x] ?? 0)),
    ),
  );
  return { name: "degrees", steps };
}

/** 18 — the Euler walk: cross every wire exactly once. */
export function euler(nodes: string[], edges: WEdge[], start: string): Demo {
  const left = new Map<string, string[]>();
  for (const e of edges) {
    left.set(e.a, [...(left.get(e.a) ?? []), e.b]);
    left.set(e.b, [...(left.get(e.b) ?? []), e.a]);
  }
  const marks: Record<string, Mark> = {};
  const used = new Set<string>();
  const key = (a: string, b: string): string => [a, b].sort().join("");
  const steps: Step[] = [
    {
      say: `the Euler walk from ${start}: cross every wire once, never twice`,
      net: (() => {
        const placed = ring(nodes);
        return {
          nodes: placed.map((n) => ({
            ...n,
            m: n.id === start ? ("hot" as Mark) : undefined,
          })),
          edges: edges.map((e) => ({ a: e.a, b: e.b, m: undefined })),
        };
      })(),
    },
  ];
  const stack = [start];
  const tour: string[] = [];
  while (stack.length) {
    const v = stack[stack.length - 1]!;
    const w = (left.get(v) ?? []).find((x) => !used.has(key(v, x)));
    if (w === undefined) {
      tour.push(stack.pop()!);
      marks[tour[tour.length - 1]!] = "done";
      steps.push({
        say: `${v} has no wires left — it goes onto the tour`,
        net: {
          nodes: ring(nodes).map((n) => ({ ...n, m: marks[n.id] })),
          edges: edges.map((e) => ({
            a: e.a,
            b: e.b,
            m: used.has(key(e.a, e.b)) ? ("done" as Mark) : undefined,
          })),
        },
        vars: [vr("stack", stack.join(" ") || "—"), vr("tour", tour.join(" "))],
      });
    } else {
      used.add(key(v, w));
      stack.push(w);
      steps.push({
        say: `cross ${v}—${w} — it will not be crossed again`,
        net: {
          nodes: ring(nodes).map((n) => ({
            ...n,
            m:
              marks[n.id] ??
              (n.id === v || n.id === w ? ("hot" as Mark) : undefined),
          })),
          edges: edges.map((e) => ({
            a: e.a,
            b: e.b,
            m: used.has(key(e.a, e.b)) ? ("done" as Mark) : undefined,
          })),
        },
        vars: [vr("stack", stack.join(" "))],
      });
    }
  }
  steps.push({
    say: `the tour reads backwards: ${tour.join(" ")}`,
    net: {
      nodes: ring(nodes).map((n) => ({ ...n, m: "done" as Mark })),
      edges: edges.map((e) => ({ a: e.a, b: e.b, m: "done" as Mark })),
    },
    vars: [vr("tour", tour.join(" "))],
  });
  return { name: "euler walk", steps };
}

/** 19 — the mother knot: a knot that reaches all of it — the last to finish is the best bet. */
export function mother(adj: Record<string, string[]>): Demo {
  const ids = flat(adj);
  const steps: Step[] = [
    snap(
      adj,
      {},
      "the mother knot: one knot that reaches every other — try the walks, the last to finish is the candidate",
    ),
  ];
  const marks: Record<string, Mark> = {};
  let last = ids[0]!;
  for (const s of ids) {
    if (marks[s]) continue;
    const queue = [s];
    marks[s] = "hot";
    while (queue.length) {
      const v = queue.shift()!;
      marks[v] = "done";
      for (const w of adj[v] ?? []) if (!marks[w]) queue.push(w);
    }
    last = s;
    steps.push(
      snap(
        adj,
        marks,
        `the walk from ${s} finished — if a mother exists, it is here`,
        [vr("candidate", s)],
      ),
    );
  }
  steps.push(
    snap(
      adj,
      { ...marks, [last]: "pick" },
      `${last} finished last — from it, every knot is reachable`,
      [vr("candidate", last)],
    ),
  );
  return { name: "mother vertex", steps };
}

/** 20 — the transpose: every wire flips its direction. */
export function transpose(adj: Record<string, string[]>): Demo {
  const ids = flat(adj);
  const steps: Step[] = [
    snap(
      adj,
      {},
      "the transpose: every wire flips — what pointed out now points in",
    ),
  ];
  const flipped: Record<string, string[]> = {};
  for (const a of ids)
    for (const b of adj[a] ?? []) flipped[b] = [...(flipped[b] ?? []), a];
  for (const a of ids)
    for (const b of adj[a] ?? [])
      steps.push(
        snap(adj, { [a]: "hot", [b]: "hot" }, `${a}→${b} becomes ${b}→${a}`),
      );
  steps.push(
    snap(
      flipped,
      {},
      `the transpose is done — the same wires, the other way: ${ids.map((a) => `${a}→[${(flipped[a] ?? []).join(",") || "—"}]`).join("  ")}`,
    ),
  );
  return { name: "transpose", steps };
}
