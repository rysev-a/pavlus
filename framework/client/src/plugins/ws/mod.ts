import { lifetimeOf } from "@pavlus/devtools/scope";
import { debugInfo } from "@pavlus/devtools/dispatch";
import type { InputDispatch } from "@pavlus/devtools";
import type { Plugin } from "../../core/types.ts";

export type WsEffect =
  | {
      plugin: "ws";
      type: "connect";
      id: string;
      url: string;
      onOpen?: string;
      /** Payload is the received data (JSON frames are parsed). */
      onMessage?: string;
      onClose?: string;
      onError?: string;
    }
  | {
      plugin: "ws";
      type: "subscribe";
      id?: string;
      topic: string;
      onMessage: string;
    }
  | { plugin: "ws"; type: "unsubscribe"; id?: string; topic: string }
  | { plugin: "ws"; type: "send"; id: string; data: unknown }
  | { plugin: "ws"; type: "close"; id: string; code?: number; reason?: string };

/** The subset of `WebSocket` the plugin needs, so tests can fake it. */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface WsPluginOptions {
  create?: (url: string) => SocketLike;
}

export interface WsPlugin extends Plugin<WsEffect> {
  /** Ids of open or connecting sockets. */
  connections(): string[];
}

export function createWsPlugin(opts: WsPluginOptions = {}): WsPlugin {
  const create =
    opts.create ?? ((url) => new WebSocket(url) as unknown as SocketLike);
  type Connection = {
    socket: SocketLike;
    id: string;
    open: boolean;
    drop: () => void;
  };
  type Subscriber = { deliver: (payload: unknown) => void; remove: () => void };
  type Listeners = Map<AbortSignal | undefined, Subscriber>;
  const sockets = new Map<string, Connection>();
  const topics = new Map<string, Map<string, Listeners>>();
  const key = (scope: string, id: string) => JSON.stringify([scope, id]);

  function control(
    address: string,
    type: "subscribe" | "unsubscribe",
    topic: string,
  ) {
    const connection = sockets.get(address);
    if (connection?.open)
      connection.socket.send(JSON.stringify({ type, topic }));
  }

  return {
    handle(effect, dispatch: InputDispatch) {
      const id = effect.id ?? "live";
      const local = key(lifetimeOf(dispatch)?.scope ?? "", id);
      // A child can listen on an app connection without owning its lifetime.
      // Retain the address while disconnected so an unsubscribe before
      // reconnect removes the old local topic instead of a shared one.
      const address =
        sockets.has(local) || topics.has(local) ? local : key("", id);
      const signal = lifetimeOf(dispatch)?.signal;
      switch (effect.type) {
        case "subscribe": {
          const { topic, onMessage } = effect;
          let channels = topics.get(address);
          if (!channels) topics.set(address, (channels = new Map()));
          let listeners = channels.get(topic);
          if (!listeners) channels.set(topic, (listeners = new Map()));
          const deliver = (payload: unknown) =>
            dispatch(
              { id: onMessage, payload },
              debugInfo(dispatch)?.trace && {
                type: "message",
                label: topic,
                detail: { socket: id },
                subscription: true,
              },
            );
          const previous = listeners.get(signal);
          if (previous) {
            previous.deliver = deliver;
            return;
          }
          const remove = () => {
            signal?.removeEventListener("abort", remove);
            listeners.delete(signal);
            if (listeners.size) return;
            channels.delete(topic);
            if (!channels.size) topics.delete(address);
            control(address, "unsubscribe", topic);
          };
          signal?.addEventListener("abort", remove, { once: true });
          listeners.set(signal, { deliver, remove });
          if (listeners.size === 1) control(address, "subscribe", topic);
          return;
        }
        case "unsubscribe":
          return topics.get(address)?.get(effect.topic)?.get(signal)?.remove();
        case "connect": {
          sockets.get(local)?.drop();
          const socket = create(effect.url);
          const cleanup = () => {
            signal?.removeEventListener("abort", drop);
            socket.onopen =
              socket.onmessage =
              socket.onclose =
              socket.onerror =
                null;
            sockets.delete(local);
          };
          const drop = () => {
            cleanup();
            socket.close();
          };
          const connection = { socket, id, open: false, drop };
          sockets.set(local, connection);
          signal?.addEventListener("abort", drop, { once: true });
          socket.onopen = () => {
            if (sockets.get(local) !== connection) return;
            connection.open = true;
            for (const topic of topics.get(local)?.keys() ?? [])
              control(local, "subscribe", topic);
            if (effect.onOpen)
              dispatch(
                { id: effect.onOpen },
                debugInfo(dispatch)?.trace && { type: "open", label: id },
              );
          };
          socket.onmessage = (ev) => {
            if (sockets.get(local) !== connection) return;
            let data = ev.data;
            if (typeof data === "string") {
              try {
                data = JSON.parse(data);
              } catch {
                /* plain text frame */
              }
            }
            if (
              data &&
              typeof data === "object" &&
              "topic" in data &&
              typeof data.topic === "string"
            ) {
              const listeners = topics.get(local)?.get(data.topic);
              const payload =
                "payload" in data
                  ? data.payload
                  : "data" in data
                    ? data.data
                    : data;
              if (listeners)
                for (const subscriber of [...listeners.values()])
                  subscriber.deliver(payload);
            }
            if (effect.onMessage)
              dispatch(
                { id: effect.onMessage, payload: data },
                debugInfo(dispatch)?.trace && {
                  type: "message",
                  label: id,
                  subscription: true,
                },
              );
          };
          socket.onclose = (ev) => {
            if (sockets.get(local) !== connection) return;
            cleanup();
            if (effect.onClose)
              dispatch(
                {
                  id: effect.onClose,
                  payload: { code: ev.code, reason: ev.reason },
                },
                debugInfo(dispatch)?.trace && {
                  type: "close",
                  label: id,
                  subscription: true,
                },
              );
          };
          socket.onerror = () => {
            if (sockets.get(local) !== connection) return;
            if (effect.onError)
              dispatch(
                { id: effect.onError },
                debugInfo(dispatch)?.trace && { type: "error", label: id },
              );
          };
          return;
        }
        case "send": {
          const connection = sockets.get(address);
          if (!connection)
            throw new Error('pavlus/ws: no connection "' + id + '"');
          connection.socket.send(
            typeof effect.data === "string"
              ? effect.data
              : JSON.stringify(effect.data),
          );
          return;
        }
        case "close":
          sockets.get(local)?.socket.close(effect.code, effect.reason);
      }
    },
    connections: () => [...sockets.values()].map((s) => s.id),
    dispose() {
      for (const connection of sockets.values()) connection.drop();
      for (const channels of topics.values())
        for (const listeners of channels.values())
          for (const sub of listeners.values()) sub.remove();
    },
  };
}

export type { WsEffector } from "./helpers.ts";
export { wsEffector } from "./helpers.ts";
