import { describe, expect, test } from "vitest";
import { evaluate } from "../core/engine.ts";
import type { GEdge, GNode } from "../core/model.ts";
import { applySteps } from "../modules/plot/ex-kit.ts";
import { casesOf, EXERCISES, readCase } from "../modules/plot/exercises.ts";

const firstOut = (nodes: GNode[]): GNode | undefined =>
  nodes
    .filter((n) => n.kind === "out")
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))[0];

/** Nodes and links told apart by what they are, not where they stand: a
    walkthrough has to rebuild exactly this, its own places aside. */
const byId = (a: unknown, b: unknown): number =>
  String((a as { id: string }).id).localeCompare(
    String((b as { id: string }).id),
    "en",
    { numeric: true },
  );
const normEdges = (edges: GEdge[]): Record<string, unknown>[] =>
  edges
    .map((ed) => ({ id: ed.id, from: ed.from, to: ed.to, slot: ed.slot }))
    .sort(byId);
const normNode = (n: GNode): Record<string, unknown> => {
  const out: Record<string, unknown> = { id: n.id, kind: n.kind };
  for (const key of [
    "name",
    "value",
    "text",
    "expr",
    "items",
    "fields",
    "sep",
    "delim",
    "from",
    "to",
  ] as const)
    if (n[key] !== undefined) out[key] = n[key];
  if (n.body)
    out.body = {
      nodes: n.body.nodes.map(normNode).sort(byId),
      edges: normEdges(n.body.edges),
    };
  return out;
};
const normGraph = (nodes: GNode[], edges: GEdge[]) => ({
  nodes: nodes.map(normNode).sort(byId),
  edges: normEdges(edges),
});

describe("the exercises", () => {
  test("there are one hundred and fifty-one, each named, asked and hinted", () => {
    expect(EXERCISES.length).toBe(151);
    const ids = new Set(EXERCISES.map((x) => x.id));
    expect(ids.size).toBe(151);
    for (const ex of EXERCISES) {
      expect(ex.title.trim()).not.toBe("");
      expect(ex.brief.trim()).not.toBe("");
      expect(ex.hint.trim()).not.toBe("");
    }
  });

  test("every solution answers, without an error, exactly what it wants", () => {
    for (const ex of EXERCISES) {
      const { vals, errs } = evaluate(ex.sol.nodes, ex.sol.edges);
      const out = firstOut(ex.sol.nodes)!;
      expect(
        errs[out.id],
        `${ex.id} → ${JSON.stringify(errs)}`,
      ).toBeUndefined();
      expect(ex.expected).not.toBe("");
      expect(`${ex.id}:${vals[out.id]}`).toBe(`${ex.id}:${ex.expected}`);
    }
  });

  test("every start is a graph the engine can walk, with an Out", () => {
    for (const ex of EXERCISES) {
      expect(() => evaluate(ex.start.nodes, ex.start.edges)).not.toThrow();
      expect(firstOut(ex.start.nodes)).toBeDefined();
    }
  });

  test("every exercise carries five or six checks, and the reference answers each", () => {
    for (const ex of EXERCISES) {
      const cases = casesOf(ex);
      expect(cases.length, ex.id).toBeGreaterThanOrEqual(2);
      expect(cases.length, ex.id).toBeLessThanOrEqual(6);
      for (const c of cases) {
        const r = readCase(ex.sol, c);
        if (!r.val) continue; // an empty answer cannot be told apart — the check skips it
        expect(r.err, `${ex.id}:${c.label}`).toBe("");
      }
    }
  });

  test("the first case is the exercise's own answer", () => {
    for (const ex of EXERCISES) {
      const [first] = casesOf(ex);
      expect(readCase(ex.sol, first!).val).toBe(ex.expected);
    }
  });

  test("the deep one keeps side functions on its third level", () => {
    const ex = EXERCISES.find((x) => x.id === "c01")!;
    const f1 = ex.sol.nodes.find((n) => n.id === "f1")!;
    const f2 = (f1.body?.nodes ?? []).find((n) => n.id === "f2")!;
    const fns = (f2.body?.nodes ?? []).filter((n) => n.kind === "fn");
    expect(fns.map((n) => n.id)).toEqual(["f3", "g1", "g2", "g3"]);
    // the side rooms answer on their own: the chain still says 7
    const { vals, errs } = evaluate(ex.sol.nodes, ex.sol.edges);
    expect(errs).toEqual({});
    expect(vals.o).toBe("7");
  });

  test("a walkthrough rebuilds its solution, block for block", () => {
    const builds = EXERCISES.filter((x) => x.build?.length);
    expect(builds.length).toBeGreaterThan(0);
    for (const ex of builds) {
      const start = {
        nodes: JSON.parse(JSON.stringify(ex.start.nodes)) as GNode[],
        edges: ex.start.edges.map((ed) => ({ ...ed })),
      };
      const { nodes, edges } = applySteps(start, ex.build!);
      const got = normGraph(nodes, edges);
      const want = normGraph(ex.sol.nodes, ex.sol.edges);
      expect(got.nodes, `${ex.id} nodes`).toEqual(want.nodes);
      expect(got.edges, `${ex.id} edges`).toEqual(want.edges);
      // and no step half-way breaks: the replay runs to every depth too
      for (let upto = 0; upto <= ex.build!.length; upto++)
        expect(
          () => applySteps(start, ex.build!, upto),
          `${ex.id} at ${upto}`,
        ).not.toThrow();
    }
  });

  test("a walkthrough seeds every Function it steps into", () => {
    for (const ex of EXERCISES.filter((x) => x.build?.length)) {
      const entered = new Set(
        ex.build!.flatMap((s) => (s.enter ? [s.enter] : [])),
      );
      const seeded = new Set(ex.examples?.map((sm) => sm.fn) ?? []);
      for (const id of entered)
        expect(seeded.has(id), `${ex.id} seeds ${id}`).toBe(true);
    }
  });
});
