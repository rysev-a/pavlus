import { expect, it } from "vitest";
import { type Effect, type Message } from "@pavlus/core";
import { HostEngine as Engine, scopeEffect } from "./mod.ts";
import {
  createApp,
  type InputDispatch as Dispatch,
  DevEngine,
  debugInfo,
  type StepTrace,
} from "./mod.ts";

it.each([Engine, DevEngine])(
  "only an explicit effect can reach another plugin in %s",
  (Runtime) => {
    let count = 0;
    const seen: number[] = [];
    const write = { plugin: "store", type: "increment" };
    // A plugin left over from an older app must never receive a broadcast.
    const view = {
      onState() {
        throw Error("unexpected state broadcast");
      },
      handle(effect: Effect) {
        seen.push(effect.value as number);
      },
    };
    const store = {
      getState: () => count,
      handle() {
        count++;
      },
    };
    const engine = new Runtime<number>(
      ({ id }, state) =>
        id === "paint"
          ? [{ plugin: "view", type: "show", value: state }]
          : [write],
      { store, view },
    );
    engine.dispatch({ id: "save" });
    engine.perform(write);
    expect(seen).toEqual([]);
    engine.dispatch({ id: "paint" });
    expect(seen).toEqual([2]);
  },
);

it("links plugin inputs without adding tracing fields or guessing by message name", () => {
  const traces: StepTrace[] = [];
  const outputs: Message[] = [];
  const handlers: Dispatch[] = [];
  const effect = Object.freeze({ plugin: "radio", type: "listen" });
  const reply = Object.freeze({ id: "same" });
  const engine = createApp({
    init: { id: "init" },
    app(message: Message) {
      outputs.push(message);
      return message.id === "init" ? [effect, effect] : [];
    },
    plugins: {
      radio: {
        handle(_, dispatch) {
          handlers.push(dispatch);
        },
      },
    },
    onStep: Object.assign(
      (_m: Message, _effects: Effect[], trace?: StepTrace) =>
        traces.push(trace!),
      { trace: true },
    ),
  });
  handlers[1](reply, { type: "frame", subscription: true });
  handlers[0](reply, { type: "ack" });
  handlers[1](reply, { type: "frame", subscription: true });
  expect(traces.map((t) => t.seq)).toEqual([1, 2, 3, 4]);
  expect(traces[1].cause).toBeUndefined();
  expect(traces[1].event).toEqual({
    plugin: "radio",
    type: "frame",
    registeredBy: { plugin: "radio", seq: 1, index: 1 },
  });
  expect(traces[2].cause).toEqual({ plugin: "radio", seq: 1, index: 0 });
  expect(traces[3].event).toEqual(traces[1].event);
  expect(outputs.slice(1)).toEqual([reply, reply, reply]);
  expect(Object.keys(effect)).toEqual(["plugin", "type"]);
  handlers[0](reply, { type: "late" });
  expect(outputs).toHaveLength(5);
});

it("traces startup and late instances of the same plugin under their registration keys", () => {
  const traces: StepTrace[] = [];
  const client = () => ({
    init(dispatch: Dispatch) {
      dispatch({ id: "online" }, { type: "connect" });
    },
    handle(_: Effect, dispatch: Dispatch) {
      dispatch({ id: "loaded" });
    },
  });
  const engine = createApp({
    plugins: { publicApi: client() },
    app: ({ id }) =>
      id === "load"
        ? [
            { plugin: "adminApi", type: "get" },
            { plugin: "publicApi", type: "get" },
          ]
        : [],
    onStep: Object.assign(
      (_m: Message, _effects: Effect[], trace?: StepTrace) =>
        traces.push(trace!),
      { trace: true },
    ),
  });
  engine.use("adminApi", client());
  engine.dispatch({ id: "load" });
  expect(traces.slice(0, 2).map((t) => t.event?.plugin)).toEqual([
    "publicApi",
    "adminApi",
  ]);
  expect(traces.slice(3).map((t) => t.cause)).toEqual([
    { plugin: "adminApi", seq: 3, index: 0 },
    { plugin: "publicApi", seq: 3, index: 1 },
  ]);
});

it("does not enable tracing for ordinary steps", () => {
  const seen: Message[] = [];
  const engine = createApp({
    app: (m: Message) => {
      seen.push(m);
      return m.id === "start" ? [{ plugin: "stream", type: "read" }] : [];
    },
    plugins: {
      stream: {
        handle(_e, c: Dispatch) {
          expect(debugInfo(c)).toBeUndefined();
          c({ id: "read" }, { type: "frame", subscription: true });
        },
      },
    },
    onStep: (_m, _e, t) => expect(t).toBeUndefined(),
  });
  engine.dispatch({ id: "start" });
  expect(seen[1]).toEqual({ id: "read" });
});

it("observes each effect by position before draining synchronous replies, even on failure", () => {
  const events: unknown[] = [];
  let value = 0;
  const repeated = { plugin: "counter", type: "inc" };
  const observer = Object.assign(
    (msg: Message, _effects: Effect[], step?: StepTrace) => {
      events.push(msg.id);
      step!.afterEffect = (index, before, after) =>
        events.push([index, before, after]);
    },
    { trace: true },
  );
  const engine = createApp<number>({
    getState: () => value,
    app: ({ id }) =>
      id === "run"
        ? [repeated, repeated]
        : id === "fail"
          ? [{ plugin: "counter", type: "throw" }]
          : [],
    plugins: {
      counter: {
        handle(effect, dispatch) {
          ++value;
          if (effect.type === "throw") throw Error("failed after write");
          dispatch({ id: "reply" });
        },
      },
    },
    onStep: observer,
  });
  engine.dispatch({ id: "run" });
  expect(events).toEqual(["run", [0, 0, 1], [1, 1, 2], "reply", "reply"]);
  expect(() => engine.dispatch({ id: "fail" })).toThrow("failed after write");
  expect(events.slice(-2)).toEqual(["fail", [0, 2, 3]]);
});

it("keeps normal trace observers free of state instrumentation unless requested", () => {
  const state = { title: "original" };
  let snapshots = 0;
  const run = (trace: boolean) => {
    snapshots = 0;
    const engine = createApp<typeof state>({
      getState() {
        ++snapshots;
        return state;
      },
      app(_, input) {
        expect(input).toBe(state);
        return [{ plugin: "test", type: "ping" }];
      },
      plugins: { test: { handle() {} } },
      onStep: Object.assign(() => {}, { trace }),
    });
    engine.dispatch({ id: "start" });
    return snapshots;
  };
  expect(run(true)).toBe(run(false));
});

it("runs the same effects and explicit replies with tracing on or off", () => {
  function run(trace: boolean) {
    const seen: string[] = [];
    const traces: StepTrace[] = [];
    let state = 0;
    const store = {
      getState: () => state,
      handle(_: Effect, dispatch: Dispatch) {
        seen.push("store");
        state++;
        dispatch({ id: "reply" });
        dispatch({ id: "paint" }, { type: "update", subscription: true });
      },
    };
    const engine = createApp<number>({
      app(msg, input) {
        seen.push(msg.id + " " + input);
        return msg.id === "init"
          ? [
              { plugin: "action", type: "write" },
              { plugin: "store", type: "set" },
            ]
          : [];
      },
      plugins: {
        store,
        action: {
          handle() {
            seen.push("action");
          },
        },
      },
      onStep: Object.assign(
        (_: Message, _effects: Effect[], step?: StepTrace) => {
          if (step) traces.push(step);
        },
        { trace },
      ),
    });
    engine.dispatch({ id: "init" });
    return { seen, traces };
  }
  const ordinary = run(false);
  const recorded = run(true);
  expect(ordinary.seen).toEqual([
    "init 0",
    "action",
    "store",
    "reply 1",
    "paint 1",
  ]);
  expect(recorded.seen).toEqual(ordinary.seen);
  expect(ordinary.traces).toEqual([]);
  const origin = { seq: 1, index: 1, plugin: "store" };
  expect(recorded.traces[1].cause).toEqual(origin);
  expect(recorded.traces[2].event?.registeredBy).toEqual(origin);
});

it.each([Engine, DevEngine])(
  "gives plugins only a plain reply function in %s",
  (Runtime) => {
    const events: string[] = [];
    const replies: Dispatch[] = [];
    const engine = new Runtime(
      (message) => {
        events.push(message.id);
        return message.id === "go" ? [{ plugin: "test", type: "read" }] : [];
      },
      {
        test: {
          init(dispatch) {
            replies.push(dispatch);
          },
          handle(_, dispatch) {
            replies.push(dispatch);
          },
        },
      },
    );
    const send = engine.dispatch;
    send({ id: "go" });
    expect(replies).toHaveLength(2);
    for (const dispatch of replies) {
      expect(typeof dispatch).toBe("function");
      expect(Object.keys(dispatch)).toEqual([]);
      expect(dispatch).not.toHaveProperty("dispatchEffect");
      expect(dispatch).not.toHaveProperty("getState");
      dispatch({ id: "reply" });
    }
    replies[1]({ id: "late" });
    expect(events).toEqual(["go", "reply", "reply", "late"]);
  },
);

it("selects DevEngine only when an observer is installed", () => {
  const options = { app: () => [], plugins: {} };
  const plain = createApp(options);
  const dev = createApp({ ...options, onStep: () => {} });
  expect(plain.constructor).toBe(Engine);
  expect(dev.constructor).toBe(DevEngine);
});

it("shows DevTools and the plugin the same scoped effect, with ownership removed", () => {
  let recorded: Effect | undefined;
  let handled: Effect | undefined;
  const engine = new DevEngine(
    () => [
      scopeEffect(
        { plugin: "work", type: "run" },
        { name: "child", select: (s) => s },
      ),
    ],
    {
      work: {
        handle(effect) {
          handled = effect;
        },
      },
    },
    {
      onStep: Object.assign(
        (_: Message, effects: Effect[], trace?: StepTrace) => {
          recorded = effects[0];
          expect(trace?.scopes).toEqual(["child"]);
        },
        { trace: true },
      ),
    },
  );
  engine.start({ id: "init" });
  expect(handled).toEqual({ plugin: "work", type: "run" });
  expect(handled).toBe(recorded);
  expect(Object.getOwnPropertySymbols(handled!)).toEqual([]);
});

it.each([Engine, DevEngine])(
  "stops only the closed card’s replies in %s",
  (Runtime) => {
    const replies = new Map<string, Dispatch>();
    const seen: string[] = [];
    const engine = new Runtime(({ id }) => {
      if (id !== "open") {
        seen.push(id);
        return [];
      }
      return ["cards.7", "cards.8"].map((name) =>
        scopeEffect(
          { plugin: "request", type: "load", name },
          { name, select: (state) => state },
        ),
      );
    }, {});
    engine.use("request", {
      handle(effect, dispatch) {
        replies.set(effect.name, dispatch);
      },
    });

    engine.dispatch({ id: "open" });
    engine.releaseScope("cards.7");
    replies.get("cards.7")!({ id: "seven" });
    replies.get("cards.8")!({ id: "eight" });
    replies.get("cards.8")!({ id: "late" });
    expect(seen).toEqual(["eight", "late"]);
  },
);

it.each([Engine, DevEngine])(
  "keeps queued background replies when a page leaves in %s",
  (Runtime) => {
    const seen: string[] = [];
    const engine = new Runtime(
      (message) => {
        seen.push(message.id);
        return message.id === "exit"
          ? [
              { plugin: "screen", type: "close" },
              { plugin: "screen", type: "render" },
            ]
          : [];
      },
      {
        screen: {
          handle(effect, dispatch) {
            seen.push(effect.type);
            if (effect.type === "close") {
              dispatch({ id: "background.loaded" });
              engine.releaseScope("shop");
            }
          },
        },
      },
    );
    engine.dispatch({ id: "exit" });
    expect(seen).toEqual(["exit", "close", "render", "background.loaded"]);
  },
);

it("accepts a state provider defined directly in the plugin object", () => {
  const engine = new Engine(() => [], {
    model: { getState: () => 42, handle() {} },
  });
  expect(engine.getState()).toBe(42);
});

it("uses the same state reader for the handler and the host", () => {
  const first = { getState: () => 1, handle() {} };
  const second = { getState: () => 2, handle() {} };
  function read(
    providers: Record<string, typeof first>,
    getState?: () => number,
  ) {
    const seen: unknown[] = [];
    const engine = new Engine(
      (_, state) => {
        seen.push(state);
        return [];
      },
      providers,
      { getState },
    );
    const late = { getState: () => 4, handle() {} };
    engine.use("late", late);
    engine.dispatch({ id: "read" });
    seen.push(engine.getState());
    return seen;
  }
  expect(read({})).toEqual([undefined, undefined]);
  expect(read({ first, second })).toEqual([1, 1]);
  expect(read({ first, second }, () => 3)).toEqual([3, 3]);
});
