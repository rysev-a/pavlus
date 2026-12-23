import { getIn, type Path, segments } from "@pavlus/paths";
import {
  applyChange,
  type StoreChange,
  type StoreEffect,
  type UpdateEffect,
} from "./changes.ts";
import type { StatefulPlugin } from "../../core/types.ts";
import type { ViewChange } from "../../runtime/vnode.ts";
import { produceWithPaths } from "./produce.ts";

export { getIn, type Path } from "@pavlus/paths";
export {
  applyChange,
  type StoreChange,
  type StoreEffect,
  type UpdateEffect,
} from "./changes.ts";
export {
  commonRoot,
  type Produced,
  produce,
  produceWithPaths,
} from "./produce.ts";

/** Payload of a successful store write. Pass changes only with this snapshot pair. */
export interface StorePaint<S> {
  prev: S;
  next: S;
  changes?: readonly ViewChange[];
}

export interface HistoryEntry {
  timestamp: number;
  effect: StoreChange | UpdateEffect;
  /** Applying this to the state after `effect` restores the state before it. */
  restoreEffect: StoreChange;
}

export interface StorePluginOptions {
  /** Expose the current state under message.injected[registrationName]. */
  inject?: boolean;
  /** Clock for history timestamps. Defaults to `Date.now`. */
  now?: () => number;
  /** Oldest entries are dropped beyond this size. Default 1000. */
  maxHistory?: number;
  /** Collect bounded write hints until a paired DOM commit. */
  trackChanges?: boolean;
}

export interface StorePlugin<S> extends StatefulPlugin<S, StoreEffect> {
  readonly history: readonly HistoryEntry[];
  /** Consume hints only for the exact interval since the last commit. */
  takeChanges?(previous: unknown, next: unknown): StorePaint<S>["changes"];
}

function writeHint(effect: StoreChange): ViewChange {
  const { type, path } = effect;
  if (type === "merge") return { type, path, keys: Object.keys(effect.value) };
  if (type === "move") return { type, path, from: effect.from, to: effect.to };
  if (type === "insert") return { type, path, index: effect.index };
  return { type, path };
}

/** Computes the effect that undoes `change` when applied to the result. */
function restoreFor(before: unknown, change: StoreChange): StoreChange {
  const segs = segments(change.path);
  const set = (path: Path, value: unknown): StoreChange => ({
    plugin: "store",
    type: "set",
    path,
    value,
  });
  const old = getIn(before, segs);

  // Where does the change first touch something that did not exist (or, for
  // `remove`, which element goes away)? Everything below that point is new.
  let depth = segs.length;
  if (!old.exists) {
    depth = 0;
    while (
      depth < segs.length &&
      getIn(before, segs.slice(0, depth + 1)).exists
    )
      depth++;
    depth++;
  }
  const parentPath = segs.slice(0, depth - 1);
  const parent = getIn(before, parentPath);
  if (
    depth > 0 &&
    Array.isArray(parent.value) &&
    (change.type === "remove" || !old.exists)
  ) {
    // Adding or removing an array element shifts indices: restore the whole array.
    return set(parentPath, parent.value);
  }
  return old.exists
    ? set(change.path, old.value)
    : { plugin: "store", type: "remove", path: segs.slice(0, depth) };
}

/**
 * Holds the application state and a history of every change. Each entry
 * stores the effect and the `restoreEffect` that reverts it, so state can
 * be rolled back (undo, time travel) without snapshots.
 */
export function createStorePlugin<S>(
  initial: S,
  opts: StorePluginOptions = {},
): StorePlugin<S> {
  const now = opts.now ?? Date.now;
  const max = opts.maxHistory ?? 1000;
  let state = initial;
  const history: HistoryEntry[] = [];
  let pending: { prev: S; changes: ViewChange[] } | undefined;

  const change = (effect: StoreChange, record: boolean): boolean => {
    const next = applyChange(state, effect) as S;
    if (next === state) return false;
    if (record && max > 0) {
      history.push({
        timestamp: now(),
        effect,
        restoreEffect: restoreFor(state, effect),
      });
      if (history.length > max) history.shift();
    }
    if (opts.trackChanges) {
      // Keep just the starting snapshot. Long or incomplete intervals
      // revert to a full diff, including undo and recipe writes.
      if (!record || (pending && pending.changes.length >= 64))
        pending = undefined;
      else {
        pending ??= { prev: state, changes: [] };
        const hint = writeHint(effect);
        pending.changes.push(
          typeof hint.path === "string"
            ? hint
            : { ...hint, path: [...hint.path] },
        );
      }
    }
    state = next;
    return true;
  };

  const undo = (): boolean => {
    const entry = history.pop();
    if (!entry) return false;
    change(entry.restoreEffect, false);
    return true;
  };

  const update = (
    effect: UpdateEffect,
    record: boolean,
    fields?: Set<string>,
  ): boolean => {
    // Resolve at execution time. An earlier effect may have removed this row.
    // Draft only stored data, never the props merged into a child's input.
    const path = segments(effect.path ?? "");
    let target: unknown = state;
    for (const key of path) {
      if (!target || typeof target !== "object" || !Object.hasOwn(target, key))
        return false;
      target = (target as Record<string | number, unknown>)[key];
    }
    if (path.length && target == null) return false;
    const { next, changed, root } = produceWithPaths(
      target,
      effect.recipe as (s: unknown) => void,
      fields,
    );
    if (!changed) return false;
    // Restoring a scoped draft also undoes additions and deletions within it.
    const restorePath = path.length ? path : root;
    if (record && max > 0) {
      history.push({
        timestamp: now(),
        effect,
        restoreEffect: {
          plugin: "store",
          type: "set",
          path: restorePath,
          value: getIn(state, restorePath).value,
        },
      });
      if (history.length > max) history.shift();
    }
    pending = undefined;
    state = (
      path.length
        ? applyChange(state, {
            plugin: "store",
            type: "set",
            path,
            value: next,
          })
        : next
    ) as S;
    return true;
  };

  return {
    get history() {
      return history;
    },
    getState: () => state,
    ...(opts.inject && { injectMessage: () => state }),
    takeChanges(previous, next) {
      const writes = pending;
      pending = undefined;
      return writes && writes.prev === previous && state === next
        ? writes.changes
        : undefined;
    },
    handle(effect: StoreEffect, dispatch) {
      switch (effect.type) {
        case "set":
        case "merge":
        case "insert":
        case "move":
        case "remove":
        case "update": {
          const prev = state;
          const fields =
            effect.type === "update" && effect.onSuccess !== undefined
              ? new Set<string>()
              : undefined;
          const changed =
            effect.type === "update"
              ? update(effect, true, fields)
              : change(effect, true);
          if (changed && effect.onSuccess !== undefined) {
            const payload: StorePaint<S> = { prev, next: state };
            if (effect.type !== "update") payload.changes = [writeHint(effect)];
            else if (fields?.size && fields.size <= 64)
              payload.changes = [
                { type: "update", path: effect.path ?? [], keys: [...fields] },
              ];
            dispatch({ id: effect.onSuccess, origin: "store", payload });
          }
          return;
        }
        case "undo":
        case "restoreTo": {
          const prev = state;
          if (effect.type === "undo") {
            for (let i = 0; i < (effect.steps ?? 1) && undo(); i++);
          } else {
            while (
              history.length &&
              history[history.length - 1].timestamp > effect.timestamp
            )
              undo();
          }
          if (prev !== state && effect.onSuccess !== undefined)
            dispatch({
              id: effect.onSuccess,
              origin: "store",
              payload: { prev, next: state },
            });
          return;
        }
      }
    },
  };
}

export type { StoreEffector } from "./helpers.ts";
export { storeEffector } from "./helpers.ts";
