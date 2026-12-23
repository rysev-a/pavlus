import type { TimeEffect } from "./mod.ts";

type Of<T extends TimeEffect["type"]> = Extract<TimeEffect, { type: T }>;

/** Builders for time effects. */
export interface TimeEffector {
  /** Replies with the current time (ms since epoch) as message `replyTo`. */
  now<R extends string>(replyTo: R): Of<"now"> & { replyTo: R };
  /** Fires message `replyTo` (with `payload`) once after `ms`. Restarts timer `id`. */
  setTimeout<R extends string>(
    id: string,
    ms: number,
    replyTo: R,
    payload?: unknown,
  ): Of<"setTimeout"> & { replyTo: R };
  /** Fires message `replyTo` (with `payload`) every `ms`. Restarts timer `id`. */
  setInterval<R extends string>(
    id: string,
    ms: number,
    replyTo: R,
    payload?: unknown,
  ): Of<"setInterval"> & { replyTo: R };
  /** Stops timer `id` (timeout or interval). */
  cancel(id: string): Of<"cancel">;
  /** Stops every timer in this scope. */
  cancelAll(): Of<"cancelAll">;
}

/**
 * ```ts
 * import { timeEffector as time } from "@pavlus/client/plugins/time";
 *
 * // debounce: starting the same id again cancels the previous timer
 * return [time.setTimeout("search", 300, "searchFire", query)];
 * ```
 */
export const timeEffector: TimeEffector = {
  now: (replyTo) => ({ plugin: "time", type: "now", replyTo }),
  setTimeout: (id, ms, replyTo, payload) =>
    payload === undefined
      ? { plugin: "time", type: "setTimeout", id, ms, replyTo }
      : { plugin: "time", type: "setTimeout", id, ms, replyTo, payload },
  setInterval: (id, ms, replyTo, payload) =>
    payload === undefined
      ? { plugin: "time", type: "setInterval", id, ms, replyTo }
      : { plugin: "time", type: "setInterval", id, ms, replyTo, payload },
  cancel: (id) => ({ plugin: "time", type: "cancel", id }),
  cancelAll: () => ({ plugin: "time", type: "cancelAll" }),
};
