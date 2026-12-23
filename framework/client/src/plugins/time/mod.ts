import { debugInfo } from "@pavlus/devtools/dispatch";
import type { InputDispatch } from "@pavlus/devtools";
import { scopedResources } from "../scoped.ts";
import type { Plugin } from "../../core/types.ts";

export type TimeEffect =
  /** Reply with the current time in ms since epoch. */
  | { plugin: "time"; type: "now"; replyTo: string }
  /** (Re)starts the timer `id`. A running timer with the same id is cancelled. */
  | {
      plugin: "time";
      type: "setTimeout";
      id: string;
      ms: number;
      replyTo: string;
      payload?: unknown;
    }
  | {
      plugin: "time";
      type: "setInterval";
      id: string;
      ms: number;
      replyTo: string;
      payload?: unknown;
    }
  | { plugin: "time"; type: "cancel"; id: string }
  | { plugin: "time"; type: "cancelAll" };

export interface TimePluginOptions {
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (handle: unknown) => void;
}

export interface TimePlugin extends Plugin<TimeEffect> {
  /** Ids of timers currently running. */
  active(): string[];
}

/** Everything about time: the clock, timeouts and intervals, all cancellable by id. */
export function createTimePlugin(opts: TimePluginOptions = {}): TimePlugin {
  const now = opts.now ?? Date.now;
  const st = opts.setTimeout ?? ((f, ms) => globalThis.setTimeout(f, ms));
  const ct = opts.clearTimeout ?? ((h) => globalThis.clearTimeout(h as number));
  const si = opts.setInterval ?? ((f, ms) => globalThis.setInterval(f, ms));
  const ci =
    opts.clearInterval ?? ((h) => globalThis.clearInterval(h as number));
  const timers = scopedResources<() => void>((cancel) => cancel());

  return {
    handle(effect, dispatch: InputDispatch) {
      switch (effect.type) {
        case "now":
          return dispatch({ id: effect.replyTo, payload: now() });
        case "setTimeout": {
          timers.remove(dispatch, effect.id);
          const h = st(() => {
            if (timers.get(dispatch, effect.id) !== stop) return;
            timers.remove(dispatch, effect.id);
            dispatch(
              { id: effect.replyTo, payload: effect.payload },
              debugInfo(dispatch)?.trace && {
                type: "timeout",
                label: effect.id,
                detail: { ms: effect.ms },
              },
            );
          }, effect.ms);
          const stop = () => ct(h);
          timers.set(dispatch, effect.id, stop);
          return;
        }
        case "setInterval": {
          timers.remove(dispatch, effect.id);
          const h = si(
            () =>
              dispatch(
                { id: effect.replyTo, payload: effect.payload },
                debugInfo(dispatch)?.trace && {
                  type: "tick",
                  label: effect.id,
                  detail: { ms: effect.ms },
                  subscription: true,
                },
              ),
            effect.ms,
          );
          timers.set(dispatch, effect.id, () => ci(h));
          return;
        }
        case "cancel":
          return timers.remove(dispatch, effect.id);
        case "cancelAll":
          timers.clear(dispatch);
      }
    },
    active: timers.ids,
    dispose: timers.dispose,
  };
}

export type { TimeEffector } from "./helpers.ts";
export { timeEffector } from "./helpers.ts";
