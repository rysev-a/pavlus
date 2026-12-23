import { lifetimeOf } from "@pavlus/devtools/scope";
import { expect, test, vi } from "vitest";
import { createApp } from "../core/mod.ts";
import type { Effect, Message, Dispatch } from "../core/types.ts";
import { createHttpPlugin, httpEffector as http } from "../plugins/http/mod.ts";
import { createTimePlugin, timeEffector as time } from "../plugins/time/mod.ts";
import {
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { Component, namespace, mapEffects, attachChild } from "./mod.ts";

const save = http.request({
  id: "save",
  url: "/save",
  onSuccess: "saved",
  onError: "failed",
});
function requests() {
  const calls: { signal: AbortSignal; finish: () => void }[] = [];
  const plugin = createHttpPlugin({
    fetch: (_, init) =>
      new Promise<Response>((resolve) => {
        calls.push({
          signal: init!.signal!,
          finish: () => resolve(Response.json({ ok: true })),
        });
      }),
  });
  return { calls, plugin };
}
const card = (m: Message) =>
  m.id === "save" ? [save] : m.id === "cancel" ? [http.cancel("save")] : [];

test("two children using the same request ID both save, even through a parent effect transform", async () => {
  const { plugin, calls } = requests();
  const ids: string[] = [];
  const board = mapEffects(
    namespace("card", card, { each: "cards" }),
    (effects) => effects.map((e) => ({ ...e, url: "/api" + e.url })),
  );
  const app = createApp({
    plugins: { http: plugin },
    getState: () => ({ board: { cards: { 7: {}, 8: {} } } }),
    app: namespace("board", board, { key: "board" }),
    onStep: (m) => ids.push(m.id),
  });
  app.dispatch({ id: "board.card.7.save" });
  app.dispatch({ id: "board.card.8.save" });
  expect(calls.map((c) => c.signal.aborted)).toEqual([false, false]);
  calls[1].finish();
  calls[0].finish();
  await plugin.settled();
  expect(ids.slice(2)).toEqual(["board.card.8.saved", "board.card.7.saved"]);
  expect(save.id).toBe("save");
  app.dispose();
});

test("cancel, replace and delete affect only the targeted card and stale replies cannot reach a reused key", async () => {
  const { plugin, calls } = requests();
  const seen: string[] = [];
  const state = createStorePlugin({ cards: { 7: {}, 8: {} } });
  class Board extends Component {
    children = { card: { component: card, each: "cards" } };
  }
  const app = createApp({
    app: new Board(),
    plugins: { store: state, http: plugin },
    onStep: (m) => seen.push(m.id),
  });
  for (const id of [
    "card.7.save",
    "card.8.save",
    "card.7.save",
    "card.7.cancel",
    "card.7.save",
  ])
    app.dispatch({ id });
  expect(calls.map((c) => c.signal.aborted)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  app.perform(store.set("cards", { 8: {} }));
  expect(calls[3].signal.aborted).toBe(true);
  app.perform(store.set("cards", { 7: {}, 8: {} }));
  app.dispatch({ id: "card.7.save" });
  for (const c of calls) c.finish();
  await plugin.settled();
  expect(seen.filter((id) => id.endsWith(".saved"))).toEqual([
    "card.8.saved",
    "card.7.saved",
  ]);
  app.dispose();
});

test("detaching a parent tears down nested timers and ignores late replies", () => {
  const ctxs: Dispatch[] = [];
  const log: string[] = [];
  class Root extends Component {}
  const root = new Root();
  const timePlugin = createTimePlugin();
  const app = createApp({
    app: root,
    plugins: {
      time: timePlugin,
      capture: {
        handle(_e: Effect, ctx: Dispatch) {
          ctxs.push(ctx);
        },
      },
    },
    onStep: (m) => log.push(m.id),
  });
  const attach = () =>
    attachChild(root, "feature", {
      component: namespace("chat", () => [
        time.setInterval("tick", 10000, "tick"),
        { plugin: "capture", type: "wait" },
      ]),
    });
  const detach = attach();
  app.dispatch({ id: "feature.chat.open" });
  expect(timePlugin.active()).toEqual(["tick"]);
  detach();
  expect(lifetimeOf(ctxs[0])?.signal?.aborted).toBe(true);
  expect(timePlugin.active()).toEqual([]);
  attach();
  ctxs[0]({ id: "feature.chat.late" });

  expect(log).toEqual(["feature.chat.open"]);
  expect(ctxs).toHaveLength(1);
  app.dispose();
});

test("switching routes ends the previous scope even when the next route uses the same component", () => {
  const { plugin, calls } = requests();
  class Site extends Component {
    routing = {
      "/post/:id": {
        name: "post",
        component: (m: Message) => (m.id === "enter" ? [save] : []),
      },
    };
  }
  const app = createApp({
    app: new Site(),
    plugins: { http: plugin, store: createStorePlugin({}) },
  });
  const go = (path: string) =>
    app.dispatch({ id: "routeChanged", payload: { path } });
  go("/post/1");
  go("/post/2");
  expect(calls.map((c) => c.signal.aborted)).toEqual([true, false]);
  go("/");
  expect(calls[1].signal.aborted).toBe(true);
  app.dispose();
});

test("timers and cancelAll are independent for siblings and cleanup runs on dispose", () => {
  vi.useFakeTimers();
  try {
    const seen: string[] = [];
    const plugin = createTimePlugin();
    const app = createApp({
      plugins: { time: plugin },
      getState: () => ({ cards: { a: {}, b: {} } }),
      onStep: (m) => seen.push(m.id),
      app: namespace(
        "card",
        (m: Message) =>
          m.id === "start"
            ? [time.setInterval("poll", 5, "tick")]
            : m.id === "stop"
              ? [time.cancelAll()]
              : [],
        { each: "cards" },
      ),
    });
    for (const id of ["card.a.start", "card.b.start", "card.a.stop"])
      app.dispatch({ id });
    vi.advanceTimersByTime(5);
    expect(seen.slice(3)).toEqual(["card.b.tick"]);
    app.dispose();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("a conditional namespace retires queued replies and resources when a sibling effect hides it", () => {
  const state = createStorePlugin({ visible: true });
  const seen: string[] = [];
  const plugin = createTimePlugin();
  const app = createApp({
    plugins: { store: state, time: plugin },
    onStep: (m) => seen.push(m.id),
    app: namespace(
      "dialog",
      () => [
        time.setInterval("poll", 1000, "tick"),
        time.now("ready"),
        store.set("visible", false),
      ],
      { active: (s) => s.visible },
    ),
  });
  app.dispatch({ id: "dialog.show" });
  expect(plugin.active()).toEqual([]);
  app.dispatch({ id: "dialog.show" });
  expect(plugin.active()).toEqual([]);
  expect(seen).toEqual(["dialog.show", "dialog.show"]);
  app.dispose();
});

test("a reply cannot revive a child removed by an external state provider", async () => {
  const { plugin, calls } = requests();
  let state: { cards: Record<string, object> } = { cards: { 7: {} } };
  const seen: string[] = [];
  const app = createApp({
    app: namespace("card", card, { each: "cards" }),
    getState: () => state,
    plugins: { http: plugin },
    onStep: (m) => seen.push(m.id),
  });
  app.dispatch({ id: "card.7.save" });
  state = { cards: {} };
  calls[0].finish();
  await plugin.settled();
  expect(seen).toEqual(["card.7.save"]);
  app.dispose();
});

test("an unrelated immutable write skips 10,000 live rows, deletion still aborts the removed row", () => {
  let reads = 0;
  const rows = Object.fromEntries(
    Array.from({ length: 10000 }, (_, i) => [i, {}]),
  );
  const cards = new Proxy(rows, {
    get(target, key) {
      reads++;
      return Reflect.get(target, key);
    },
  });
  const signals: AbortSignal[] = [];
  const state = createStorePlugin({ board: { cards, title: "" } });
  const app = createApp({
    app: namespace(
      "board",
      namespace("card", () => [{ plugin: "hold", type: "watch" }], {
        each: "cards",
      }),
      { key: "board" },
    ),
    plugins: {
      store: state,
      hold: {
        handle(_, ctx) {
          signals.push(lifetimeOf(ctx)!.signal);
        },
      },
    },
  });
  for (let i = 0; i < 10000; i++)
    app.dispatch({ id: "board.card." + i + ".watch" });
  expect(signals).toHaveLength(10000);
  reads = 0;
  app.perform(store.set("board.title", "other"));
  expect(reads).toBe(0);
  const next = { ...rows };
  delete next[123];
  app.perform(store.set("board.cards", next));
  expect(signals[123].aborted).toBe(true);
  expect(signals[124].aborted).toBe(false);
  app.dispose();
});
