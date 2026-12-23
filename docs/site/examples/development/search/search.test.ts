// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { run } from "./engine.js";
import { start } from "./main.js";

afterEach(() => { vi.useRealTimers(); });

test("a synchronous reply waits for the current effects", () => {
  const order: string[] = [];
  const module = { subscribe() {}, handle(value: string) {
    order.push(value);
    if (value === "first") next({ id: "b" });
  } };
  const next = run(({ id }: { id: string }) =>
    (id === "a" ? ["first", "second"] : ["reply"]).map(payload => ({ type: "dom", payload })),
    { dom: module, store: module, http: module, timer: module });
  next({ id: "a" });
  expect(order).toEqual(["first", "second", "reply"]);
});

const labels = {
  title: "Search", idle: "Idle", waiting: "Waiting", loading: "Loading",
  missing: "Missing", failed: "Failed", samples: [{ email: "b@example.org", label: "B" }],
};

test("search ignores a slow reply even when the server ignores abort", async () => {
  vi.useFakeTimers();
  const pending: Array<{ signal: AbortSignal; resolve: (value: {name: string}) => void }> = [];
  const find = vi.fn((_email: string, signal: AbortSignal) =>
    new Promise(resolve => pending.push({ signal, resolve })));
  const root = document.createElement("div");
  const dispose = start(root, labels, find);
  const field = root.querySelector("input")!;
  function input(value: string) {
    field.value = value;
    field.dispatchEvent(new Event("input"));
  }

  input("a");
  vi.advanceTimersByTime(300);
  input("A@EXAMPLE.ORG");
  vi.advanceTimersByTime(349);
  expect(find).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(find.mock.calls[0][0]).toBe("a@example.org");
  root.querySelector("button")!.click();
  expect(field.value).toBe("b@example.org");
  expect(pending[0].signal.aborted).toBe(true);
  vi.advanceTimersByTime(350);
  pending[1].resolve({ name: "B" });
  await Promise.resolve();
  pending[0].resolve({ name: "A" });
  await Promise.resolve();
  expect(root.querySelector("output")!.textContent).toBe("B");
  expect(root.querySelector("input")).toBe(field);
  input("c");
  input("");
  vi.advanceTimersByTime(400);
  expect(find).toHaveBeenCalledTimes(2);
  expect(root.querySelector("output")!.textContent).toBe("Idle");
  input("d");
  vi.advanceTimersByTime(350);
  dispose();
  expect(pending[2].signal.aborted).toBe(true);
  expect(root.childElementCount).toBe(0);
});

test("search clears the timer when the search closes", () => {
  vi.useFakeTimers();
  const root = document.createElement("div");
  const find = vi.fn();
  const dispose = start(root, labels, find);
  root.querySelector("button")!.click();
  dispose();
  vi.advanceTimersByTime(350);
  expect(find).not.toHaveBeenCalled();
});
