// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createApp as pavlus } from "@pavlus/core";
import { createApp as lesson } from "./engine.js";
import { createHandler } from "./app.js";
import { options } from "./main.js";
import { Store } from "./store.js";

afterEach(() => { vi.useRealTimers(); });

test("a write preserves the previous snapshot", () => {
  const store = new Store();
  const before = store.injectMessage();
  store.handle({ key: "completed", data: 1 });
  expect(before.completed).toBe(0);
  expect(store.injectMessage().completed).toBe(1);
});

test("one reply updates the name and the count", () => {
  const app = createHandler({});
  const state = { completed: 2, entries: [], pending: "maya@example.org" };
  const effects = app({ id: "result", payload: { name: "Maya" }, injected: { store: state } });
  expect(effects).toContainEqual(expect.objectContaining({
    plugin: "dom", payload: expect.objectContaining({ target: "output", nodes: ["Maya"] }),
  }));
  expect(effects).toContainEqual({
    plugin: "store", type: "set", key: "completed", data: 3,
  });
  expect(state.completed).toBe(2);
});

for (const [name, create] of Object.entries({ lesson, pavlus })) {
  test(name + " counts only the current reply and cancels work on close", async () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    const labels = { title: "Search", idle: "Idle", waiting: "Waiting",
      loading: "Loading", counter: "Replies", samples: [], inputId: "email" };
    const pending: Array<{ signal: AbortSignal; reply: (user: { name: string }) => void }> = [];
    const find = (email: string, signal: AbortSignal) =>
      new Promise(reply => pending.push({ signal, reply }));
    const config = options(root, labels, find);
    const engine = create(config);
    function input(value: string) {
      const field = root.querySelector("input")!;
      field.value = value;
      field.dispatchEvent(new Event("input"));
      vi.advanceTimersByTime(350);
    }
    input("maya@example.org");
    input("noah@example.org");
    expect(pending[0].signal.aborted).toBe(true);
    pending[1].reply({ name: "Noah" });
    pending[0].reply({ name: "Maya" });
    await Promise.resolve();
    expect(root.querySelector("output")!.textContent).toBe("Noah");
    expect(root.querySelector(".completed")!.textContent).toBe("1");
    input("maya@example.org");
    engine.dispatch({ id: "search.close" });
    expect(root.childElementCount).toBe(0);
    expect(pending[2].signal.aborted).toBe(true);
    pending[2].reply({ name: "Maya" });
    await Promise.resolve();
    expect(config.plugins.store.injectMessage().completed).toBe(1);
    engine.dispatch({ id: "init" });
    expect(root.querySelector("input")).toBeTruthy();
  });

  test(name + " stops a synchronous message loop", () => {
    let calls = 0;
    expect(() => create({
      init: { id: "again" },
      app: () => [{ plugin: "loop", type: "repeat" }],
      plugins: { loop: { handle(_: unknown, dispatch: (msg: { id: string }) => void) {
        calls++;
        dispatch({ id: "again" });
      } } },
    })).toThrow(/message loop/i);
    expect(calls).toBe(10_000);
  });
}
