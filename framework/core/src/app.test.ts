import { expect, it } from "vitest";
import { createApp, type Effect, type Message } from "./mod.ts";

it("keeps request context separate when the app reuses an effect", () => {
  const query = { plugin: "pg", type: "query" };
  const traced: Effect[] = [];
  const handled: Effect[] = [];
  const app = createApp({
    app: () => [query],
    onStep: (_message, effects) => traced.push(...effects),
    plugins: [{ name: "pg", handle: (effect) => handled.push(effect) }],
  });

  app.dispatch({ id: "projects.list", ctx: { rid: "first" } });
  app.dispatch({ id: "projects.list", ctx: { rid: "second" } });
  app.dispose();

  expect(handled).toEqual([
    { ...query, ctx: { rid: "first" } },
    { ...query, ctx: { rid: "second" } },
  ]);
  expect(traced).toEqual(handled);
  expect(query).not.toHaveProperty("ctx");
});

it("reports committed changes, discards pending replies and preserves the original error", () => {
  let value = 0;
  const seen: string[] = [];
  const notified: number[] = [];
  const failure = new Error("offline");
  const app = createApp<number>({
    getState: () => value,
    app({ id }) {
      seen.push(id);
      if (id !== "save") return [];
      return [
        { plugin: "test", type: "change" },
        { plugin: "test", type: "fail" },
      ];
    },
    plugins: [
      {
        name: "test",
        handle(effect, ctx) {
          if (effect.type === "fail") throw failure;
          value++;
          ctx.dispatch({ id: "changed" });
        },
        onState(next, ctx) {
          notified.push(next);
          ctx.dispatch({ id: "observer" });
          throw new Error("observer failed");
        },
      },
    ],
  });
  expect(() => app.dispatch({ id: "save" })).toThrow(failure);
  expect(notified).toEqual([1]);
  app.dispatch({ id: "refresh" });
  expect(seen).toEqual(["save", "refresh"]);
  app.dispose();
});

it("batches a message's effects, with synchronous replies drained in FIFO order", () => {
  const seen: string[] = [];
  let value = 0;
  const app = createApp<number>({
    getState: () => value,
    app({ id }, state) {
      seen.push(id + "@" + state);
      return id === "start"
        ? ["a", "b", "c"].map((type) => ({ plugin: "test", type }))
        : [];
    },
    plugins: [
      {
        name: "test",
        handle(effect, ctx) {
          value++;
          ctx.dispatch({ id: effect.type });
        },
        onState(next) {
          seen.push("state@" + next);
        },
      },
    ],
  });
  app.dispatch({ id: "start" });
  expect(seen).toEqual(["start@0", "state@3", "a@3", "b@3", "c@3"]);
  app.dispose();
});

it("uses the same notification and disposal rules for both direct effect APIs", () => {
  let value = 0;
  const seen: string[] = [];
  let direct!: (effect: Effect) => void;
  const effect = { plugin: "test", type: "increment" };
  const app = createApp<number>({
    getState: () => value,
    app: ({ id }) => {
      seen.push(id);
      return [];
    },
    plugins: [
      {
        name: "test",
        init(ctx) {
          direct = ctx.dispatchEffect;
        },
        handle(e, ctx) {
          if (e.type === "increment") {
            value++;
            ctx.dispatch({ id: "reply" });
          }
        },
        onState(next) {
          seen.push("state@" + next);
        },
      },
    ],
  });
  app.perform(effect);
  direct(effect);
  app.perform({ ...effect, type: "noop" });
  expect(seen).toEqual(["state@1", "reply", "state@2", "reply"]);
  app.dispose();
  direct(effect);
  app.perform(effect);
  expect(value).toBe(2);
});

it("binds context per operation, preserves overrides and never modifies a shared reply", () => {
  const send: (() => void)[] = [];
  const observed: Message[] = [];
  const shared = Object.freeze({ id: "done" });
  const app = createApp({
    app: (msg) =>
      msg.id === "start" ? [{ plugin: "async", type: "run" }] : [],
    plugins: [
      {
        name: "async",
        handle(_effect, ctx) {
          send.push(() => {
            ctx.dispatch(shared);
            ctx.dispatch({ id: "override", ctx: { rid: "explicit" } });
          });
        },
      },
    ],
    onStep: (msg) => {
      if (msg.id !== "start") observed.push(msg);
    },
  });
  app.dispatch({ id: "start", ctx: { rid: "first" } });
  app.dispatch({ id: "start", ctx: { rid: "second" } });
  send[1]();
  send[0]();
  expect(observed.map((m) => m.ctx?.rid)).toEqual([
    "second",
    "explicit",
    "first",
    "explicit",
  ]);
  expect(shared).not.toHaveProperty("ctx");
  app.dispose();
});

it("delivers a direct write made by an observer before processing replies", () => {
  let value = 0;
  const seen: string[] = [];
  const increment = { plugin: "counter", type: "increment" };
  const app = createApp<number>({
    getState: () => value,
    app(msg, state) {
      seen.push(msg.id + "@" + state);
      return [];
    },
    plugins: [
      {
        name: "counter",
        handle() {
          value++;
        },
        onState(next, ctx) {
          seen.push("state@" + next);
          if (next === 1) {
            ctx.dispatch({ id: "check" });
            ctx.dispatchEffect(increment);
          }
        },
      },
    ],
  });
  app.perform(increment);
  expect(seen).toEqual(["state@1", "state@2", "check@2"]);
  app.dispose();
});
