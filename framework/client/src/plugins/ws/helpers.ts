import type { WsEffect } from "./mod.ts";

type Of<T extends WsEffect["type"]> = Extract<WsEffect, { type: T }>;

/** Builders for WebSocket effects. */
export interface WsEffector {
  /** Opens connection `id`; an open connection with the same id is closed first. */
  connect<const O extends Omit<Of<"connect">, "plugin" | "type">>(
    options: O,
  ): { plugin: "ws"; type: "connect" } & O;
  /** Listen on a named socket (default "live") until this scope ends. */
  subscribe<const O extends Omit<Of<"subscribe">, "plugin" | "type">>(
    options: O,
  ): { plugin: "ws"; type: "subscribe" } & O;
  unsubscribe(topic: string, id?: string): Of<"unsubscribe">;
  /** Sends `data` (strings as they are, anything else as JSON) on connection `id`. */
  send(id: string, data: unknown): Of<"send">;
  /** Closes connection `id`. */
  close(id: string, code?: number, reason?: string): Of<"close">;
}

/**
 * ```ts
 * import { wsEffector as ws } from "@pavlus/client/plugins/ws";
 *
 * return [ws.connect({ id: "chat", url: "wss://example.com", onMessage: "chat.received" })];
 * ```
 */
export const wsEffector: WsEffector = {
  connect: (options) => ({ plugin: "ws", type: "connect", ...options }),
  subscribe: (options) => ({ plugin: "ws", type: "subscribe", ...options }),
  unsubscribe: (topic, id) => ({
    plugin: "ws",
    type: "unsubscribe",
    topic,
    ...(id === undefined ? {} : { id }),
  }),
  send: (id, data) => ({ plugin: "ws", type: "send", id, data }),
  close: (id, code, reason) => ({
    plugin: "ws",
    type: "close",
    id,
    ...(code !== undefined && { code }),
    ...(reason !== undefined && { reason }),
  }),
};
