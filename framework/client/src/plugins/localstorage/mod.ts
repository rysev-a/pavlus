import type { Effect, Plugin } from "../../core/types.ts";

/**
 * Where a page keeps its data between visits: `save` writes a text under a
 * key, `load` reads it back. The storage is `localStorage` when the browser
 * has it, and RAM when it does not (a sandboxed frame, a test): the page
 * works the same, it just forgets when it closes.
 */

export type LocalStorageEffect = Effect & { plugin: "localstorage" } & (
    | { type: "save"; key: string; text: string }
    | { type: "load"; key: string; onSuccess: string }
  );

type Of<T extends LocalStorageEffect["type"]> = Extract<
  LocalStorageEffect,
  { type: T }
>;

/** Builders for localstorage effects. */
export interface LocalStorageEffector {
  /** Saves a text under a key; no reply (a full disk is ignored). */
  save(key: string, text: string): Of<"save">;
  /** Replies `{ text }` (null when nothing is saved) to `onSuccess`. */
  load(key: string, onSuccess: string): Of<"load">;
}

/**
 * ```ts
 * import { localStorageEffector as storage } from "@pavlus/client/plugins";
 *
 * return [storage.save("vp-graph-v1", graphText(state))];
 * ```
 */
export const localStorageEffector: LocalStorageEffector = {
  save: (key, text) => ({ plugin: "localstorage", type: "save", key, text }),
  load: (key, onSuccess) => ({
    plugin: "localstorage",
    type: "load",
    key,
    onSuccess,
  }),
};

export interface LocalStorageOptions {
  /** Defaults to `localStorage`, RAM when there is none. */
  storage?: Pick<Storage, "getItem" | "setItem">;
}

/** a store that keeps the values in a map: it forgets when the page closes */
const ram = (): Pick<Storage, "getItem" | "setItem"> => {
  const mem = new Map<string, string>();
  return {
    getItem: (key) => mem.get(key) ?? null,
    setItem: (key, value) => void mem.set(key, value),
  };
};

export function createLocalStoragePlugin(
  opts: LocalStorageOptions = {},
): Plugin<LocalStorageEffect, unknown> {
  // looked at on every effect: a test may put `localStorage` in place later
  let ramStore: Pick<Storage, "getItem" | "setItem"> | undefined;
  const store = (): Pick<Storage, "getItem" | "setItem"> => {
    if (opts.storage) return opts.storage;
    try {
      if (globalThis.localStorage) return globalThis.localStorage;
    } catch {
      /* blocked: the ram store keeps the values for this page */
    }
    return (ramStore ??= ram());
  };
  return {
    name: "localstorage",
    handle(effect, ctx) {
      if (effect.type === "save") {
        try {
          store().setItem(effect.key, effect.text);
        } catch {
          /* full or blocked: the project just is not saved */
        }
        return;
      }
      let text: string | null = null;
      try {
        text = store().getItem(effect.key) ?? null;
      } catch {
        text = null;
      }
      ctx.dispatch({ id: effect.onSuccess, payload: { text } });
    },
  };
}
