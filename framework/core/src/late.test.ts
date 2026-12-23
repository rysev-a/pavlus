import { expect, it } from "vitest";
import { Engine, createApp, type Plugin, type Dispatch } from "./mod.ts";

it("starts late plugins before the first effect and removes them exactly once", () => {
  const calls: string[] = [];
  let state = 0;
  const engine = createApp({
    plugins: {},
    app: (m) => [{ plugin: "late", type: m.id }],
  });
  const late: Plugin = {
    init(dispatch) {
      calls.push("init");
      dispatch({ id: "hello" });
    },
    handle(e) {
      calls.push(e.type);
      state++;
    },
    dispose() {
      calls.push("bye");
    },
  };
  const remove = engine.use("late", late);
  expect(() => engine.use("late", late)).toThrow(/duplicate/);
  engine.perform({ plugin: "late", type: "test" });
  remove();
  remove();
  expect(() => engine.dispatch({ id: "hello" })).toThrow(/no plugin/);
  expect(calls).toEqual(["init", "hello", "test", "bye"]);
  expect(state).toBe(2);
  const removeAgain = engine.use("late", late);
  remove();
  removeAgain();
  expect(calls.slice(-3)).toEqual(["init", "hello", "bye"]);
  expect(state).toBe(3);
});
it("rolls back failed registration and keeps startup plugins active", () => {
  const log: string[] = [];
  const plugin = (name: string) => ({
    handle() {},
    dispose() {
      log.push(name);
    },
  });
  const initial = Object.freeze(plugin("first"));
  const plugins = Object.freeze({ first: initial });
  const engine = createApp({ app: () => [], plugins });
  expect(() =>
    engine.use("second", {
      ...plugin("second"),
      init() {
        throw Error("broken");
      },
    }),
  ).toThrow("broken");
  const removeSecond = engine.use("second", plugin("second"));
  const remove = engine.use("third", plugin("third"));
  remove();
  removeSecond();
  expect(log).toEqual(["second", "third", "second"]);
  expect(Object.keys(plugins)).toEqual(["first"]);
});

it("removes numeric registrations independently", () => {
  const stopped: string[] = [];
  const plugin = (key: string) => ({
    handle() {},
    dispose() {
      stopped.push(key);
    },
  });
  const engine = new Engine(() => [], { log: plugin("log") });
  const two = engine.use("2", plugin("2"));
  const one = engine.use("1", plugin("1"));
  one();
  two();
  expect(stopped).toEqual(["1", "2"]);
});

it("passes the exact same dispatch to startup and dynamic plugins", () => {
  const callbacks: Dispatch[] = [];
  const seen: string[] = [];
  const plugin: Plugin = {
    init(send) {
      callbacks.push(send);
    },
    handle(_, send) {
      callbacks.push(send);
    },
  };
  const engine = new Engine(
    ({ id }) => {
      seen.push(id);
      return [];
    },
    { initial: plugin },
  );
  engine.perform({ plugin: "initial", type: "read" });
  const remove = engine.use("late", plugin);
  engine.perform({ plugin: "late", type: "read" });
  remove();
  engine.use("late", plugin);
  expect(callbacks).toHaveLength(5);
  for (const send of callbacks) expect(send).toBe(engine.dispatch);
  callbacks[3]({ id: "after-removal" });
  expect(seen).toEqual(["after-removal"]);
});

it("lets a plugin cancel its own work without dropping queued messages", () => {
  const seen: string[] = [];
  const finish: (() => void)[] = [];
  const engine = new Engine(({ id }) => {
    seen.push(id);
    return id === "open" ? [{ plugin: "shop", type: "read" }] : [];
  }, {});
  const controller = new AbortController();
  const remove = engine.use("shop", {
    handle(_, send) {
      send({ id: "started" });
      finish.push(() => {
        if (!controller.signal.aborted) send({ id: "loaded" });
      });
      remove();
    },
    dispose() {
      controller.abort();
    },
  });
  engine.dispatch({ id: "open" });
  finish[0]();
  expect(seen).toEqual(["open", "started"]);
});

it("defers messages and direct effects until boot and late initialization finish", () => {
  const calls: string[] = [];
  const engine = new Engine((m) => [{ plugin: "target", type: m.id }], {
    first: {
      handle() {},
      init(dispatch) {
        dispatch({ id: "message" });
        engine.perform({ plugin: "target", type: "direct" });
      },
    },
    target: {
      init() {
        calls.push("started");
      },
      handle(e) {
        calls.push(e.type);
      },
    },
  });
  engine.start({ id: "ready" });
  engine.use("later", {
    init(dispatch) {
      dispatch({ id: "later" });
      calls.push("installed");
    },
    handle() {},
  });
  expect(calls).toEqual([
    "started",
    "message",
    "direct",
    "ready",
    "installed",
    "later",
  ]);
  expect(() =>
    engine.use("failed", {
      init(dispatch) {
        dispatch({ id: "stale" });
        throw Error("failed init");
      },
      handle() {},
    }),
  ).toThrow("failed init");
  expect(calls).not.toContain("stale");
});

it("rolls back partially initialized plugins, discards pending work and preserves the boot error", () => {
  const log: string[] = [];

  expect(() =>
    createApp({
      app: () => {
        log.push("dispatch");
        return [];
      },
      plugins: {
        first: {
          init(c) {
            c({ id: "go" });
          },
          handle() {},
          dispose() {
            log.push("first");
          },
        },
        broken: {
          init() {
            throw Error("startup");
          },
          handle() {},
          dispose() {
            log.push("broken");
            throw Error("cleanup");
          },
        },
        never: {
          handle() {},
          dispose() {
            log.push("never");
          },
        },
      },
    }),
  ).toThrow("startup");

  expect(log).toEqual(["broken", "first"]);
});

it("keeps background replies alive when another registration fails cleanup", () => {
  const seen: string[] = [];
  let reply!: Dispatch;
  const engine = createApp({
    app: ({ id }) => {
      seen.push(id);
      return [];
    },
    plugins: {
      background: {
        init(send) {
          reply = send;
        },
        handle() {},
      },
    },
  });
  const leave = engine.use("shop", {
    handle() {},
    dispose() {
      throw Error("shop");
    },
  });
  expect(leave).toThrow("shop");
  leave();
  reply({ id: "background.loaded" });
  expect(seen).toEqual(["background.loaded"]);
});

it("rejects work after startup rolled back the plugin registry", () => {
  const failure = new Error("offline");
  let calls = 0;
  const engine = new Engine(
    () => {
      calls++;
      return [];
    },
    {
      broken: {
        init() {
          throw failure;
        },
        handle() {},
      },
    },
  );
  expect(() => engine.start()).toThrow(failure);
  expect(() => engine.start()).toThrow(failure);
  expect(() => engine.dispatch({ id: "save" })).toThrow(failure);
  expect(() => engine.perform({ plugin: "broken", type: "write" })).toThrow(
    failure,
  );
  expect(() => engine.use("late", { handle() {} })).toThrow(failure);
  expect(calls).toBe(0);
});
