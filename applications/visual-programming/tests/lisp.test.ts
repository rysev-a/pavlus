import { describe, expect, test } from "vitest";
import { type Closure, evalLisp, isClosure, parse } from "../core/lisp.ts";

describe("parse", () => {
  test("numbers, calls, nesting", () => {
    expect(parse("42")).toBe(42);
    expect(parse("-1.5")).toBe(-1.5);
    expect(parse("(+ x 1)")).toEqual(["+", "x", 1]);
    expect(parse("(if (> x 0) (* x 2) 0)")).toEqual([
      "if",
      [">", "x", 0],
      ["*", "x", 2],
      0,
    ]);
  });

  test("comments and extra space are nothing", () => {
    expect(parse("(+ 1 ; one\n 2)")).toEqual(["+", 1, 2]);
  });

  test("what is broken says what is broken", () => {
    expect(() => parse("(+ 1")).toThrow();
    expect(() => parse("+ 1 2)")).toThrow();
    expect(() => parse("")).toThrow();
    expect(() => parse("(+ 1) (- 1)")).toThrow();
    expect(() => parse("()")).toThrow();
  });
});

describe("evaluate", () => {
  const env = { x: 6, a: 3, b: 4 };

  test("arithmetic", () => {
    expect(evalLisp("(* x 10)", env)).toBe(60);
    expect(evalLisp("(+ 1 2 3)", env)).toBe(6);
    expect(evalLisp("(- x 1)", env)).toBe(5);
    expect(evalLisp("(- x)", env)).toBe(-6);
    expect(evalLisp("(/ x 2)", env)).toBe(3);
    expect(evalLisp("(% x 4)", env)).toBe(2);
    expect(evalLisp("(min a b)", env)).toBe(3);
    expect(evalLisp("(max a b)", env)).toBe(4);
    expect(evalLisp("(abs (- x))", env)).toBe(6);
    expect(evalLisp("(floor 2.7)", env)).toBe(2);
    expect(evalLisp("(round 2.5)", env)).toBe(3);
    expect(evalLisp("(sqrt 9)", env)).toBe(3);
    expect(evalLisp("(pow 2 10)", env)).toBe(1024);
  });

  test("comparisons and conditions", () => {
    expect(evalLisp("(> x 2)", env)).toBe(true);
    expect(evalLisp("(< x 2)", env)).toBe(false);
    expect(evalLisp("(>= a 3)", env)).toBe(true);
    expect(evalLisp("(= a 3)", env)).toBe(true);
    expect(evalLisp("(!= a b)", env)).toBe(true);
    expect(evalLisp("(if (> x 2) 1 0)", env)).toBe(1);
    expect(evalLisp("(if (< x 2) 1 0)", env)).toBe(0);
    expect(evalLisp("(and (> x 2) (< x 10))", env)).toBe(true);
    expect(evalLisp("(or (< x 2) (> x 100))", env)).toBe(false);
    expect(evalLisp("(not (< x 2))", env)).toBe(true);
  });

  test("what fails says why", () => {
    expect(() => evalLisp("(+ x 1)", {})).toThrow(/no such name/);
    expect(() => evalLisp("(foo x)", env)).toThrow(/no such call/);
    expect(() => evalLisp("(/ 1 0)", env)).toThrow(/zero/);
    expect(() => evalLisp("(sqrt -1)", env)).toThrow(/negative/);
    expect(() => evalLisp("(> x)", env)).toThrow(/two/);
    expect(() => evalLisp("(+ x 1", env)).toThrow();
  });

  test("a quoted word is a value of its own", () => {
    expect(parse('"age"')).toEqual({ lit: "age" });
    expect(evalLisp('(get x "age")', { x: { age: 33 } })).toBe(33);
    expect(evalLisp('(= x "a")', { x: "a" })).toBe(true);
    expect(() => evalLisp("(get x 2)", { x: {} })).toThrow(/word/);
    expect(() => evalLisp('(get x "z")', { x: {} })).toThrow(/no such key/);
    expect(() => evalLisp("(get x 2)", { x: 5 })).toThrow(/object/);
  });

  test("a function value in a name is called", () => {
    const f: Closure = { params: ["x"], body: ["*", "x", 2], env: {} };
    expect(evalLisp("(f 21)", { f })).toBe(42);
    // the names it was born with are already inside it
    const bound: Closure = {
      params: ["y"],
      body: ["+", "x", "y"],
      env: { x: 10 },
    };
    expect(evalLisp("(bound 5)", { bound })).toBe(15);
    // the wrong number of arguments says so
    expect(() => evalLisp("(f)", { f })).toThrow(/wants 1/);
  });

  test("the tools of the algorithms: len, sum, nth, take, drop", () => {
    expect(evalLisp("(len x)", { x: [1, 2, 3] })).toBe(3);
    expect(evalLisp("(len x)", { x: "chips" })).toBe(5);
    expect(evalLisp("(len x)", { x: { a: 1, b: 2 } })).toBe(2);
    expect(evalLisp("(sum x)", { x: [1, 2, 3] })).toBe(6);
    expect(evalLisp("(sum (take x 2))", { x: [5, 6, 7] })).toBe(11);
    expect(evalLisp("(nth x 1)", { x: [5, 6, 7] })).toBe(6);
    expect(evalLisp("(drop x 2)", { x: [5, 6, 7] })).toEqual([7]);
    expect(evalLisp("(sum (drop x 2))", { x: [5, 6, 7] })).toBe(7);
    expect(() => evalLisp("(nth x 3)", { x: [1] })).toThrow(/outside/);
    expect(() => evalLisp("(len x)", { x: 5 })).toThrow(/wants a list/);
    expect(() => evalLisp("(sum x)", { x: [1, "a"] })).toThrow(/numbers/);
  });

  test("an inline fn makes a function value", () => {
    const f = evalLisp("(fn (a b) (+ a b))", {});
    expect(isClosure(f)).toBe(true);
    expect(evalLisp("(f 3 4)", { f })).toBe(7);
    // it sees the names where it was born
    const g = evalLisp("(fn (x) (+ x ten))", { ten: 10 });
    expect(evalLisp("(g 5)", { g })).toBe(15);
    // its names must be words, and there must be a body
    expect(() => evalLisp("(fn x x)", {})).toThrow(/names in a list/);
    expect(() => evalLisp("(fn (1) 2)", {})).toThrow(/words/);
    expect(() => evalLisp("(fn (a))", {})).toThrow(/body/);
  });

  test("the loop tools: put, swap, repeat, fold", () => {
    const xs = [1, 2, 3];
    expect(evalLisp("(put x 1 9)", { x: xs })).toEqual([1, 9, 3]);
    expect(evalLisp("(swap x 0 2)", { x: xs })).toEqual([3, 2, 1]);
    // the list itself stays as it was — the tools are pure
    expect(xs).toEqual([1, 2, 3]);
    const twice = evalLisp("(fn (v) (* v 2))", {});
    expect(evalLisp("(repeat 3 f x)", { f: twice, x: 1 })).toBe(8);
    const add = evalLisp("(fn (a b) (+ a b))", {});
    expect(evalLisp("(fold x 0 f)", { x: [1, 2, 3], f: add })).toBe(6);
    expect(() => evalLisp("(put x 3 9)", { x: [1] })).toThrow(/outside/);
    expect(() => evalLisp("(swap x 0 5)", { x: [1] })).toThrow(/outside/);
    expect(() => evalLisp("(fold x 0 5)", { x: [1] })).toThrow(/function/);
    expect(() => evalLisp("(repeat 20001 f x)", { f: twice, x: 1 })).toThrow(
      /10000/,
    );
  });

  test("the tools of the algorithms: rev, cat, has, keys", () => {
    expect(evalLisp("(rev x)", { x: [1, 2, 3] })).toEqual([3, 2, 1]);
    expect(evalLisp("(rev x)", { x: "abc" })).toBe("cba");
    expect(evalLisp("(cat a b)", { a: [1], b: [2, 3] })).toEqual([1, 2, 3]);
    expect(evalLisp('(has x "a")', { x: { a: 1 } })).toBe(true);
    expect(evalLisp('(has x "z")', { x: { a: 1 } })).toBe(false);
    expect(evalLisp("(keys x)", { x: { a: 1, b: 2 } })).toEqual(["a", "b"]);
    expect(() => evalLisp("(rev x)", { x: 5 })).toThrow(/wants a list/);
    expect(() => evalLisp("(cat x 1)", { x: [1] })).toThrow(/two lists/);
    expect(() => evalLisp('(has x "a")', { x: [1] })).toThrow(/object/);
  });
});
