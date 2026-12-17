// The core, checked end to end: the plot's own graphs fold into the IR, the
// JavaScript backend prints them, and what the printed code answers is what
// the plot's engine answers — block for block, value for value.

import { describe, expect, test } from "vitest";
import { evaluate } from "../core/engine.ts";
import { desugarFn, desugarGraph } from "../core/ir-desugar.ts";
import { irExpr, irJs } from "../core/ir-js.ts";
import type { GEdge, GNode } from "../core/model.ts";
import {
  argN,
  e,
  fnBody,
  fnN,
  g,
  num,
  op,
  out,
} from "../modules/plot/ex-kit.ts";
import { EXERCISES } from "../modules/plot/exercises.ts";

const runJs = (code: string): unknown =>
  new Function(`"use strict";\n${code}`)();

const copy = (graph: { nodes: GNode[]; edges: GEdge[] }) => {
  const nodes = graph.nodes.map((n) => JSON.parse(JSON.stringify(n)) as GNode);
  const edges = graph.edges.map((x) => ({ ...x }));
  return { nodes, edges };
};

describe("the core ir", () => {
  test("a plain sum folds into an op and answers like the plot", () => {
    const ex = EXERCISES.find((x) => x.id === "e01")!;
    const { nodes, edges } = copy(ex.sol);
    const code = irJs(desugarGraph(nodes, edges));
    expect(runJs(code)).toBe(12);
    const { vals } = evaluate(ex.sol.nodes, ex.sol.edges);
    const o = ex.sol.nodes.find((n) => n.kind === "out")!;
    expect(vals[o.id]).toBe("12");
  });

  test("a value that feeds twice is bound once", () => {
    const { nodes, edges } = g(
      [
        num("a", 3, 40, 40),
        num("one", 1, 40, 120),
        num("two", 2, 40, 200),
        op("b", "add", 240, 40),
        op("c", "mul", 240, 120),
        op("d", "add", 400, 40),
        out("r", 560, 40),
      ],
      [
        e("w1", "a", "b", 0),
        e("w2", "one", "b", 1),
        e("w3", "a", "c", 0),
        e("w4", "two", "c", 1),
        e("w5", "b", "d", 0),
        e("w6", "c", "d", 1),
        e("w7", "d", "r"),
      ],
    );
    const code = irJs(desugarGraph(nodes, edges));
    expect(code).toContain("const v_a = 3;");
    expect(code.replace(/\s/g, "")).toContain("(v_a+1)");
    expect(runJs(code)).toBe(10);
  });

  test("five deep composes: five lambdas deep, the answer still 7", () => {
    const ex = EXERCISES.find((x) => x.id === "c01")!;
    const { nodes, edges } = copy(ex.sol);
    const code = irJs(desugarGraph(nodes, edges));
    expect((code.match(/=>/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(runJs(code)).toBe(7);
  });

  test("the pipelines print as the idioms and answer what the plot answers", () => {
    const { nodes, edges } = g(
      [
        { id: "l", kind: "list", x: 40, y: 40, items: [1, 2, 3, 4] } as GNode,
        op("f", "filter", 240, 40, "(> x 2)"),
        op("s", "sum", 400, 40),
        out("r", 560, 40),
      ],
      [e("w1", "l", "f", 0), e("w2", "f", "s", 0), e("w3", "s", "r")],
    );
    const code = irJs(desugarGraph(nodes, edges));
    expect(code).toContain(".filter((x) => (x > 2))");
    expect(code).toContain("__sum(");
    expect(runJs(code)).toBe(7);
    const { vals } = evaluate(nodes, edges);
    expect(vals.r).toBe("7");
  });

  test("the counted loop walks n times, with its helper printed once", () => {
    const { nodes, edges } = g(
      [
        num("z", 0, 40, 40),
        num("n", 5, 40, 120),
        op("r", "repeat", 240, 40, "(+ v 2)"),
        out("r2", 400, 40),
      ],
      [e("w1", "z", "r", 0), e("w2", "n", "r", 1), e("w3", "r", "r2")],
    );
    const code = irJs(desugarGraph(nodes, edges));
    expect(code).toContain("const __loop");
    expect(code).toContain("__loop(5, 0, (v) => (v + 2))");
    expect(runJs(code)).toBe(10);
    const { vals } = evaluate(nodes, edges);
    expect(vals.r2).toBe("10");
  });

  test("a Function block keeps the types it declared", () => {
    const f = fnBody(
      "f",
      0,
      0,
      g(
        [
          argN("x", "x", 40, 40),
          num("one", 1, 240, 120),
          op("a", "add", 400, 40),
          out("r", 560, 40),
        ],
        [e("w1", "x", "a", 0), e("w2", "one", "a", 1), e("w3", "a", "r")],
      ),
    );
    f.params = [{ name: "x", type: "num", ex: "1" }];
    const lam = desugarFn(f);
    expect(lam.k).toBe("lambda");
    if (lam.k === "lambda")
      expect(lam.params).toEqual([{ name: "x", t: "num" }]);
    expect(irExpr(lam)).toContain("(x + 1)");
  });

  test("the Lisp a body was written in reads as core", () => {
    const lam = desugarFn(fnN("h", "(+ x 1)", 0, 0));
    expect(irExpr(lam)).toBe("((x) => (x + 1))");
  });

  test("wires in a circle say so", () => {
    expect(() =>
      desugarGraph(
        [op("a", "add", 0, 0), op("b", "add", 0, 0)],
        [e("w1", "a", "b", 0), e("w2", "b", "a", 0)],
      ),
    ).toThrow(/circle/);
  });
});
