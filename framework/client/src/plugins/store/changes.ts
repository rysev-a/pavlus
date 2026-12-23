import {
  getIn,
  mergeAt,
  type Path,
  removeAt,
  segments,
  setAt,
} from "@pavlus/paths";

/**
 * The store sends `onSuccess` only when a write changes the state. Its
 * payload contains the snapshots `prev` and `next`. Explicit writes also
 * include `changes` so a handler can call `view.diff(prev, next, changes)`.
 */
export type StoreEffect =
  | {
      plugin: "store";
      type: "set";
      path: Path;
      value: unknown;
      onSuccess?: string;
    }
  | {
      plugin: "store";
      type: "merge";
      path: Path;
      value: Record<string, unknown>;
      onSuccess?: string;
    }
  | {
      plugin: "store";
      type: "insert";
      path: Path;
      index: number;
      value: unknown;
      onSuccess?: string;
    }
  | {
      plugin: "store";
      type: "move";
      path: Path;
      from: number;
      to: number;
      onSuccess?: string;
    }
  | { plugin: "store"; type: "remove"; path: Path; onSuccess?: string }
  /**
   * A recipe edits a draft of the stored target. Untouched branches keep
   * their identity. A scoped recipe restores the previous target on undo.
   * A root recipe records the shallowest path covering all changes.
   * The recipe function lives in memory and cannot be serialized.
   */
  | {
      plugin: "store";
      type: "update";
      /** Recipe target relative to the owning component. Defaults to its root. */
      path?: Path;
      recipe: (draft: never) => void;
      onSuccess?: string;
    }
  /** Revert the last `steps` (default 1) recorded changes. */
  | { plugin: "store"; type: "undo"; steps?: number; onSuccess?: string }
  /** Revert everything recorded after `timestamp`. */
  | {
      plugin: "store";
      type: "restoreTo";
      timestamp: number;
      onSuccess?: string;
    };

/** An explicit immutable write. */
export type StoreChange = Extract<
  StoreEffect,
  { type: "set" | "merge" | "remove" | "insert" | "move" }
>;

/** A recipe-style change (see `produce`). */
export type UpdateEffect = Extract<StoreEffect, { type: "update" }>;

/** Pure state transition for a change. Structural sharing keeps `===` valid. */
export function applyChange(state: unknown, change: StoreChange): unknown {
  const segs = segments(change.path);
  switch (change.type) {
    case "insert":
    case "move": {
      const rows = getIn(state, segs).value;
      if (!Array.isArray(rows)) return state;
      if (change.type === "insert") {
        const { index, value } = change;
        if (!Number.isInteger(index) || index < 0 || index > rows.length)
          return state;
        const copy = rows.slice();
        copy.splice(index, 0, value);
        return setAt(state, segs, copy);
      }
      const { from, to } = change;
      if (
        from === to ||
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= rows.length ||
        to >= rows.length
      )
        return state;
      const copy = rows.slice();
      copy.splice(to, 0, copy.splice(from, 1)[0]);
      return setAt(state, segs, copy);
    }
    case "set":
      return setAt(state, segs, change.value);
    case "remove":
      return removeAt(state, segs);
    case "merge":
      return mergeAt(state, segs, change.value);
  }
}
