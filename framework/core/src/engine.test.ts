import { expect, it } from "vitest";
import {
  createApp,
  type Effect,
  type EngineHandle,
  type AppFn,
  type Message,
  Engine,
} from "./mod.ts";

it("runs the same pure app directly and through an engine handle", () => {
  const app: AppFn = ({ id }) => [{ plugin: "log", type: id }];
  const recorded: Effect[] = [];
  const plugins = {
    log: { handle: (effect: Effect) => recorded.push(effect) },
  };
  const engine: EngineHandle = new Engine(app, plugins);
  const message = { id: "save" };

  const expected = app(message);
  expect(recorded).toEqual([]);
  engine.dispatch(message);
  expect(recorded).toEqual(expected);
  expect(engine).not.toHaveProperty("dispose");
});

it("leaves method binding to the caller", () => {
  const events: string[] = [];
  const counter = {
    step: 2,
    dispatch(message: Message) {
      events.push(
        message.id + " " + (Number(message.injected?.test) + this.step),
      );
      return [];
    },
  };
  const options = {
    plugins: {
      test: {
        injectMessage: () => 3,
        init: () => events.push("init"),
        handle() {},
      },
    },
  };
  const engine = createApp({ ...options, app: counter.dispatch.bind(counter) });
  engine.dispatch({ id: "add" });
  expect(events).toEqual(["init", "add 5"]);
});

it("passes application data through without copying metadata between objects", () => {
  const start = Object.freeze({ id: "start", ctx: { tag: "input" } });
  const first = Object.freeze({ plugin: "work", type: "start" });
  const second = Object.freeze({
    ...first,
    type: "continue",
    ctx: { tag: "effect" },
  });
  const delegated = Object.freeze({ ...first, type: "finish" });
  const reply = Object.freeze({ id: "done" });
  const messages: Message[] = [];
  const handled: Effect[] = [];
  const engine = createApp({
    app(message) {
      messages.push(message);
      return message.id === "start" ? [first, second] : [];
    },
    plugins: {
      work: {
        handle(effect, dispatch) {
          handled.push(effect);
          if (effect.type === "continue") {
            engine.perform(delegated);
            dispatch(reply);
          }
        },
      },
    },
  });
  engine.dispatch(start);
  expect(messages).toEqual([start, reply]);
  expect(handled).toEqual([first, second, delegated]);
});

it("keeps committed writes, discards pending replies and preserves the original error", () => {
  let value = 0;
  const seen: string[] = [];
  const failure = new Error("offline");
  const engine = createApp({
    app({ id }) {
      seen.push(id);
      if (id !== "save") return [];
      return [
        { plugin: "test", type: "change" },
        { plugin: "test", type: "fail" },
      ];
    },
    plugins: {
      test: {
        injectMessage: () => value,
        handle(effect, dispatch) {
          if (effect.type === "fail") throw failure;
          value++;
          dispatch({ id: "changed" });
        },
      },
    },
  });
  expect(() => engine.dispatch({ id: "save" })).toThrow(failure);
  expect(value).toBe(1);
  engine.dispatch({ id: "refresh" });
  expect(seen).toEqual(["save", "refresh"]);
});

it("finishes all writes before processing replies in order", () => {
  const seen: string[] = [];
  let value = 0;
  const engine = createApp({
    app({ id, injected }) {
      seen.push(id + "@" + injected?.test);
      return id === "start"
        ? ["a", "b", "c"].map((type) => ({ plugin: "test", type }))
        : [];
    },
    plugins: {
      test: {
        injectMessage: () => value,
        handle(effect, dispatch) {
          value++;
          dispatch({ id: effect.type });
        },
      },
    },
  });
  engine.dispatch({ id: "start" });
  expect(seen).toEqual(["start@0", "a@3", "b@3", "c@3"]);
});

it("reads fresh state for replies from bound and detached host operations", () => {
  let value = 0;
  const seen: string[] = [];
  let direct!: (effect: Effect) => void;
  const effect = { plugin: "test", type: "increment" };
  const engine = createApp({
    app: ({ id, injected }) => {
      seen.push(id + "@" + injected?.test);
      return [];
    },
    plugins: {
      test: {
        injectMessage: () => value,
        handle(e, dispatch) {
          if (e.type === "increment") {
            value++;
            dispatch({ id: "reply" });
          }
        },
      },
    },
  });
  direct = engine.perform;
  engine.perform(effect);
  direct(effect);
  engine.perform({ ...effect, type: "noop" });
  expect(seen).toEqual(["reply@1", "reply@2"]);

  expect(value).toBe(2);
});

it("processes replies in arrival order, including nested replies, and resets after failure", () => {
  const seen: string[] = [];
  const engine = createApp({
    app: ({ id }) => {
      if (id === "start" || id === "0") return [{ plugin: "fan", type: id }];
      if (id === "fail") throw Error("stop");
      seen.push(id);
      return [];
    },
    plugins: {
      fan: {
        handle(effect, dispatch) {
          if (effect.type === "0") return dispatch({ id: "last" });
          for (let i = 0; i < 5000; i++) dispatch({ id: String(i) });
        },
      },
    },
  });
  engine.dispatch({ id: "start" });
  expect(seen).toEqual([
    ...Array.from({ length: 4999 }, (_, i) => String(i + 1)),
    "last",
  ]);
  expect(() => engine.dispatch({ id: "fail" })).toThrow("stop");
  engine.dispatch({ id: "next" });
  expect(seen.at(-1)).toBe("next");
});

it("uses application keys for two independent instances of one plugin", () => {
  const calls: string[] = [];
  const client = (prefix: string) =>
    Object.freeze({
      init() {
        calls.push("start " + prefix);
      },
      handle(effect: Effect) {
        calls.push(prefix + effect.path);
      },
      dispose() {
        calls.push("stop " + prefix);
      },
    });
  const plugins = Object.freeze({
    publicApi: client("/api"),
    adminApi: client("/admin"),
  });
  const engine = new Engine(
    ({ id }) => [{ plugin: id, type: "get", path: "/users" }],
    plugins,
  );
  engine.dispatch({ id: "adminApi" });
  engine.dispatch({ id: "publicApi" });
  expect(() => engine.use("adminApi", client("/other"))).toThrow(/duplicate/);
  expect(calls).toEqual([
    "start /api",
    "start /admin",
    "/admin/users",
    "/api/users",
  ]);
  expect(Object.keys(plugins)).toEqual(["publicApi", "adminApi"]);
});

it("snapshots own keys and never dispatches into the object prototype", () => {
  const calls: string[] = [];
  const handler = { handle: (effect: Effect) => calls.push(effect.plugin) };
  const plugins = Object.assign(Object.create({ inherited: handler }), {
    log: handler,
  });
  const engine = new Engine(() => [], plugins);
  delete plugins.log;
  engine.perform({ plugin: "log", type: "run" });
  for (const name of ["inherited", "toString", "constructor", "__proto__"]) {
    const run = () => engine.perform({ plugin: name, type: "run" });
    expect(run).toThrow(/no plugin/);
    const remove = engine.use(name, handler);
    run();
    remove();
    expect(run).toThrow(/no plugin/);
  }
  expect(calls).toEqual([
    "log",
    "inherited",
    "toString",
    "constructor",
    "__proto__",
  ]);
});

it("explains the object registration API to JavaScript callers", () => {
  // @ts-expect-error Plugin arrays cannot provide application-defined keys.
  expect(() => new Engine(() => [], [])).toThrow(/object/);
  const engine = new Engine(() => [], {});
  // @ts-expect-error A late registration needs a key as well.
  expect(() => engine.use({ handle() {} })).toThrow("use(name, plugin)");
});

it("reads injected data when a queued reply runs and respects plugin removal", () => {
  const reply = Object.freeze({ id: "reply" });
  const seen: Message[] = [];
  let value = 0;
  const engine = new Engine(
    (message) => {
      seen.push(message);
      if (message.id !== "start") return [];
      return [
        { plugin: "work", type: "reply" },
        { plugin: "work", type: "increment" },
      ];
    },
    {
      work: {
        injectMessage: () => value,
        handle(effect, send) {
          if (effect.type === "reply") send(reply);
          else value++;
        },
      },
    },
  );
  const remove = engine.use("info", {
    injectMessage: (message) => message.id,
    handle() {},
  });
  engine.dispatch({ id: "start" });
  remove();
  engine.dispatch(reply);
  expect(seen.map((m) => m.injected)).toEqual([
    { work: 0, info: "start" },
    { work: 1, info: "reply" },
    { work: 1 },
  ]);
  expect(reply).toEqual({ id: "reply" });
});

it("calls the app with one message and reads only explicit injections", () => {
  const calls: unknown[][] = [];
  const store = { handle() {}, injectMessage: () => 4 };
  const engine = new Engine(
    (...args) => {
      calls.push(args);
      return [];
    },
    { store },
  );
  engine.dispatch({ id: "increment" });
  expect(calls).toEqual([[{ id: "increment", injected: { store: 4 } }]]);
});

it("finishes a direct effect before processing its replies in FIFO order", () => {
  const events: string[] = [];
  const engine = new Engine(
    ({ id }) => {
      events.push(id);
      return id === "first" ? [{ plugin: "view", type: "update" }] : [];
    },
    {
      view: {
        handle(effect, dispatch) {
          if (effect.type === "update") return dispatch({ id: "third" });
          dispatch({ id: "first" });
          dispatch({ id: "second" });
          events.push("mounted");
        },
      },
    },
  );
  engine.perform({ plugin: "view", type: "mount" });
  expect(events).toEqual(["mounted", "first", "second", "third"]);
});

it("discards replies from a failed direct effect and accepts the next message", () => {
  const events: string[] = [];
  const engine = new Engine(
    ({ id }) => {
      events.push(id);
      return [];
    },
    {
      view: {
        handle(_, dispatch) {
          dispatch({ id: "stale" });
          throw new Error("mount failed");
        },
      },
    },
  );
  expect(() => engine.perform({ plugin: "view", type: "mount" })).toThrow(
    "mount failed",
  );
  engine.dispatch({ id: "retry" });
  expect(events).toEqual(["retry"]);
});
