import { createApp, definePlugin, type Message } from "../core/mod.ts";
import { expect, test } from "vitest";
import { audioEffector as audio } from "../plugins/audio/mod.ts";
import { canvasEffector as canvas } from "../plugins/canvas/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";
import {
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { svgEffector as svg } from "../plugins/svg/mod.ts";
import { createTimePlugin, timeEffector as time } from "../plugins/time/mod.ts";
import { namespace } from "./mod.ts";

test("only store-origin messages slice snapshots, even when the reply is called compare", () => {
  const seen: Message[] = [];
  const card = namespace(
    "card",
    (m) => {
      seen.push(m);
      return [];
    },
    { each: "items", scope: "#/4" },
  );
  const prev = { items: { 7: { title: "Sketch" } } };
  const next = { items: { 7: { title: "Saved" } } };
  const prices = { prev: 10, next: 20, currency: "EUR" };
  card({ id: "card.7.compare", payload: prices }, next);
  card({ id: "card.7.paint", payload: prices }, next);
  card(
    { id: "card.7.compare", origin: "store", payload: { prev, next } },
    next,
  );
  expect(seen[0].payload).toBe(prices);
  expect(seen[1].payload).toBe(prices);
  expect(seen[2]).toEqual({
    id: "compare",
    origin: "store",
    payload: { prev: prev.items[7], next: next.items[7] },
  });
});

test("nested plugin builders prefix all local reply names and preserve resource IDs", () => {
  const child = namespace(
    "card",
    () => [
      canvas.frames("animation", "tick"),
      audio.play("bell", { onEnded: "ended", onError: "failed" }),
      DomPlugin.mount(
        "#host",
        { render: () => [], diff: () => [] },
        { onMounted: "ready" },
      ),
      svg.mount("#svg", { tag: "svg" }, "shown", "failed"),
      time.setTimeout("later", 10, "fire"),
    ],
    { each: "items" },
  );
  const root = namespace("board", child, { key: "board" });
  expect(
    root({ id: "board.card.7.start" }, { board: { items: { 7: {} } } }),
  ).toMatchObject([
    { id: "animation", onFrame: "board.card.7.tick" },
    {
      id: "bell",
      onEnded: "board.card.7.ended",
      onError: "board.card.7.failed",
    },
    { onMounted: "board.card.7.ready" },
    { onMounted: "board.card.7.shown", onError: "board.card.7.failed" },
    { id: "later", replyTo: "board.card.7.fire" },
  ]);
});

test("interleaved timers carry explicit payloads through a store write and reply", () => {
  const callbacks: Array<() => void> = [];
  const clock = createTimePlugin({ setTimeout: (fn) => callbacks.push(fn) });
  const seen: unknown[] = [];
  const app = createApp({
    app: (msg) => {
      if (msg.id === "start")
        return [time.setTimeout(String(msg.payload), 1, "fired", msg.payload)];
      if (msg.id === "fired") {
        seen.push([msg.id, msg.payload]);
        return [store.set("last", msg.payload, { onSuccess: "redraw" })];
      }
      if (msg.id === "redraw") {
        const { next } = msg.payload as { next: { last: string } };
        seen.push([msg.id, next.last]);
      }
      return [];
    },
    plugins: { time: clock, store: createStorePlugin({ last: "" }) },
  });
  for (const key of ["a", "b"]) app.dispatch({ id: "start", payload: key });
  callbacks[1]();
  callbacks[0]();
  expect(seen).toEqual([
    ["fired", "b"],
    ["redraw", "b"],
    ["fired", "a"],
    ["redraw", "a"],
  ]);
});

test("plugin reply fields follow the installed instance across nested children and late removal", () => {
  const effects: unknown[] = [];
  const received: string[] = [];
  const app = namespace(
    "board",
    namespace(
      "file",
      (m) => {
        received.push(m.id);
        return m.id === "send"
          ? [
              {
                plugin: "upload",
                type: "send",
                id: "local",
                onProgress: "progress",
                onChange: "literal",
              },
            ]
          : [];
      },
      { each: "files" },
    ),
    { key: "board" },
  );
  const state = { board: { files: { 7: {} } } };
  const root = createApp({ app, plugins: {}, getState: () => state });
  const upload = definePlugin({
    replies: ["onProgress"],
    handle(e, ctx) {
      effects.push(e);
      ctx({ id: String(e.onProgress) });
    },
  });
  const remove = root.use("upload", upload);
  root.dispatch({ id: "board.file.7.send" });
  expect(received).toEqual(["send", "progress"]);
  expect(effects[0]).toMatchObject({
    id: "local",
    onProgress: "board.file.7.progress",
    onChange: "literal",
  });
  const other = createApp({
    app,
    getState: () => state,
    plugins: {
      upload: {
        handle(e) {
          effects.push(e);
        },
      },
    },
  });
  other.dispatch({ id: "board.file.7.send" });
  remove();
  root.use("upload", {
    replies: [],
    handle(e) {
      effects.push(e);
    },
  });
  root.dispatch({ id: "board.file.7.send" });
  expect(effects[1]).toMatchObject({
    onProgress: "progress",
    onChange: "board.file.7.literal",
  });
  expect(effects[2]).toMatchObject({
    onProgress: "progress",
    onChange: "literal",
  });
});
