import { expect, it } from "vitest";
import { createApp, type Plugin, type PluginContext } from "./mod.ts";

it("starts late plugins before the first effect and removes them exactly once", () => {
  const calls: string[] = [];
  let state = 0;
  const app = createApp({
    getState: () => state,
    plugins: [],
    app: (m) => [{ plugin: "late", type: m.id }],
  });
  const late: Plugin = {
    name: "late",
    init(ctx) {
      calls.push("init");
      ctx.dispatch({ id: "hello" });
    },
    handle(e) {
      calls.push(e.type);
      state++;
    },
    onState(value) {
      calls.push("state " + value);
    },
    dispose() {
      calls.push("bye");
    },
  };
  const remove = app.use(late);
  expect(() => app.use(late)).toThrow(/duplicate/);
  app.perform({ plugin: "late", type: "test" });
  remove();
  remove();
  expect(() => app.dispatch({ id: "hello" })).toThrow(/no plugin/);
  expect(calls).toEqual(["init", "hello", "state 1", "test", "state 2", "bye"]);
  app.use(late);
  remove();
  app.dispose();
  expect(calls.slice(-4)).toEqual(["init", "hello", "state 3", "bye"]);
  expect(() => app.use(late)).toThrow(/disposed/);
});
it("rolls back failed initialization and disposes in reverse order", () => {
  const log: string[] = [];
  const plugin = (name: string) => ({
    name,
    handle() {},
    dispose() {
      log.push(name);
    },
  });
  const initial = Object.freeze(plugin("first"));
  const list = [initial];
  const app = createApp({ app: () => [], plugins: list });
  expect(() =>
    app.use({
      ...plugin("second"),
      init() {
        throw Error("broken");
      },
    }),
  ).toThrow("broken");
  app.use(plugin("second"));
  const remove = app.use(plugin("third"));
  app.dispose();
  remove();
  expect(log).toEqual(["second", "third", "second", "first"]);
  expect(list).toHaveLength(1);
});

it("ignores callbacks from a removed registration even after reinstalling the same plugin", () => {
  const retained: PluginContext[] = [];
  const seen: string[] = [];
  const app = createApp({
    plugins: [],
    app: (m) => {
      seen.push(m.id);
      return [];
    },
  });
  const plugin: Plugin = {
    name: "feature",
    init(ctx) {
      retained.push(ctx);
    },
    handle(_, ctx) {
      retained.push(ctx);
    },
  };
  const remove = app.use(plugin);
  app.perform({ plugin: "feature", type: "open" });
  remove();
  app.use(plugin);
  for (const ctx of retained.slice(0, 2)) {
    expect(ctx.signal?.aborted).toBe(true);
    ctx.dispatch({ id: "stale" });
    ctx.dispatchEffect({ plugin: "feature", type: "stale" });
  }
  expect(retained).toHaveLength(3);
  retained[2].dispatch({ id: "current" });
  expect(seen).toEqual(["current"]);
  app.dispose();
});
