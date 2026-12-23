// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createApp } from "../core/mod.ts";
import type { Message } from "../core/types.ts";
import { namespace, attachChild, Component } from "../component/mod.ts";
import {
  createGeolocationPlugin,
  geolocationEffector as geo,
} from "./geolocation/mod.ts";
import { createCanvasPlugin, canvasEffector as canvas } from "./canvas/mod.ts";
import {
  createServiceWorkerPlugin,
  serviceWorkerEffector as sw,
} from "./serviceworker/mod.ts";
import { DomPlugin } from "./dom/mod.ts";
import { createStorePlugin, storeEffector as store } from "./store/mod.ts";
import { createWsPlugin, wsEffector as ws, type SocketLike } from "./ws/mod.ts";

function sockets() {
  const connections: SocketLike[] = [];
  const plugin = createWsPlugin({
    create() {
      const socket: SocketLike = {
        send: vi.fn(),
        close: vi.fn(),
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
      };
      connections.push(socket);
      return socket;
    },
  });
  return { connections, plugin };
}
const connect = ws.connect({ id: "live", url: "ws://test" });
const follow = ws.subscribe({ topic: "messages", onMessage: "received" });

test("one subscription per topic on the shared socket, with delivery and cleanup per child", () => {
  const { plugin, connections } = sockets();
  const state = createStorePlugin({ cards: { 7: {}, 8: {} } });
  const replies: Message[] = [];
  const app = createApp({
    plugins: { store: state, ws: plugin },
    app: namespace(
      "card",
      (m) =>
        m.id === "open"
          ? [follow]
          : m.id === "stop"
            ? [ws.unsubscribe("messages")]
            : [],
      { each: "cards" },
    ),
    onStep: (m) => {
      if (m.id.endsWith("received")) replies.push(m);
    },
  });
  app.perform(connect);
  app.dispatch({ id: "card.7.open" });
  connections[0].onopen!({});
  app.dispatch({ id: "card.8.open" });
  app.dispatch({ id: "card.7.open" });
  const subscribed = JSON.stringify({ type: "subscribe", topic: "messages" });
  expect(connections[0].send).toHaveBeenCalledExactlyOnceWith(subscribed);
  const event = {
    data: JSON.stringify({ topic: "messages", payload: "hello" }),
  };
  connections[0].onmessage!(event);
  expect(replies).toEqual([
    { id: "card.7.received", payload: "hello" },
    { id: "card.8.received", payload: "hello" },
  ]);
  app.perform(store.set("cards", { 8: {} }));
  expect(connections[0].send).toHaveBeenCalledTimes(1);
  const stale = connections[0].onmessage!;
  app.perform(connect);
  stale(event);
  connections[1].onopen!({});
  expect(connections[1].send).toHaveBeenCalledExactlyOnceWith(subscribed);
  connections[1].onmessage!(event);
  app.dispatch({ id: "card.8.stop" });
  expect(connections[1].send).toHaveBeenLastCalledWith(
    JSON.stringify({ type: "unsubscribe", topic: "messages" }),
  );
  connections[1].onmessage!(event);
  expect(replies.slice(2)).toEqual([
    { id: "card.8.received", payload: "hello" },
  ]);
  app.dispose();
  for (const socket of connections)
    expect(socket.close).toHaveBeenCalledTimes(1);
});

test("child-owned sockets with identical IDs close independently", () => {
  const { plugin, connections } = sockets();
  const app = createApp({
    plugins: { ws: plugin },
    getState: () => ({ cards: { a: {}, b: {} } }),
    app: namespace("card", () => [connect, follow], { each: "cards" }),
  });
  app.dispatch({ id: "card.a.open" });
  app.dispatch({ id: "card.b.open" });
  app.releaseScope("card.a");
  expect(connections[0].close).toHaveBeenCalledTimes(1);
  expect(connections[1].close).not.toHaveBeenCalled();
  app.dispose();
  expect(connections[1].close).toHaveBeenCalledTimes(1);
});

test("detaching a child removes its wheel listener and keeps its sibling interactive", () => {
  class Root extends Component {}
  const root = new Root();
  document.body.innerHTML = '<div id="left"></div><div id="right"></div>';
  const attach = (name: string) =>
    attachChild(root, name, {
      component: (m) =>
        m.id === "open" ? [DomPlugin.wheel("#" + name, "scroll")] : [],
    });
  const left = attach("left");
  attach("right");
  const app = createApp({ plugins: { dom: new DomPlugin() }, app: root });
  const wheel = (name: string) =>
    !document
      .getElementById(name)!
      .dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true }),
      );
  app.dispatch({ id: "left.open" });
  app.dispatch({ id: "right.open" });
  expect(wheel("left")).toBe(true);
  left();
  expect(wheel("left")).toBe(false);
  expect(wheel("right")).toBe(true);
  app.dispose();
  expect(wheel("right")).toBe(false);
});

test("a child can drop its topic between a socket closing and reopening", () => {
  const { plugin, connections } = sockets();
  const app = createApp({
    plugins: { ws: plugin },
    app: namespace("chat", (m) =>
      m.id === "open"
        ? [connect, follow]
        : m.id === "stop"
          ? [ws.unsubscribe("messages")]
          : [connect],
    ),
  });
  app.dispatch({ id: "chat.open" });
  connections[0].onopen!({});
  connections[0].onclose!({});
  app.dispatch({ id: "chat.stop" });
  app.dispatch({ id: "chat.retry" });
  connections[1].onopen!({});
  expect(connections[1].send).not.toHaveBeenCalled();
  app.dispose();
});
test("releasing one geolocation scope clears only its watch even with the same local ID", () => {
  let id = 0;
  const clearWatch = vi.fn();
  const plugin = createGeolocationPlugin({
    navigator: {
      geolocation: {
        getCurrentPosition() {},
        watchPosition: () => ++id,
        clearWatch,
      },
    },
  });
  const app = createApp({
    plugins: { geolocation: plugin },
    getState: () => ({ cards: { 7: {}, 8: {} } }),
    app: namespace(
      "card",
      () => [geo.watch({ id: "here", onChange: "moved" })],
      { each: "cards" },
    ),
  });
  app.dispatch({ id: "card.7.locate" });
  app.dispatch({ id: "card.8.locate" });
  app.releaseScope("card.7");
  expect(clearWatch).toHaveBeenCalledExactlyOnceWith(1);
  expect(plugin.watches()).toEqual(["here"]);
  app.dispose();
  expect(clearWatch).toHaveBeenLastCalledWith(2);
});

test("canvas frames and online listeners follow the child lifetime", () => {
  let frame = 0;
  const cancel = vi.fn();
  const frames = createCanvasPlugin({
    requestAnimationFrame: () => ++frame,
    cancelAnimationFrame: cancel,
  });
  const events = new EventTarget();
  const online = createServiceWorkerPlugin({ eventTarget: events });
  const seen: string[] = [];
  const app = createApp({
    plugins: { canvas: frames, serviceworker: online },
    getState: () => ({ cards: { a: {}, b: {} } }),
    onStep: (m) => seen.push(m.id),
    app: namespace(
      "card",
      (m) =>
        m.id === "open"
          ? [
              canvas.frames("loop", "tick"),
              sw.online({ id: "network", onChange: "updated" }),
            ]
          : [],
      { each: "cards" },
    ),
  });
  app.dispatch({ id: "card.a.open" });
  app.dispatch({ id: "card.b.open" });
  app.releaseScope("card.b");
  expect(cancel).toHaveBeenCalledExactlyOnceWith(2);
  seen.length = 0;
  events.dispatchEvent(new Event("online"));
  expect(seen).toEqual(["card.a.updated"]);
  app.dispose();
  expect(cancel).toHaveBeenLastCalledWith(1);
  expect(online.onlineObservers()).toEqual([]);
});
