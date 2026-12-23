import type { Path, StoreEffect, UpdateEffect } from "./mod.ts";

type Of<T extends StoreEffect["type"]> = Extract<StoreEffect, { type: T }>;

/** The change effects answer with a message once they changed something. */
interface ChangeOptions {
  /** Message id dispatched after the change applied; skipped for a no-op. */
  onSuccess?: string;
}

interface UpdateOptions extends ChangeOptions {
  /** Existing object or array to draft, relative to this component. */
  path?: Path;
}

const success = (options?: ChangeOptions): { onSuccess: string } | object =>
  options?.onSuccess === undefined ? {} : { onSuccess: options.onSuccess };

/** Builders for store effects. */
export interface StoreEffector {
  /**
   * Sets the value at `path`, creating missing parents. `options.onSuccess`
   * is the message sent once the value changed (never for a no-op).
   */
  set<const O extends ChangeOptions = { onSuccess?: never }>(
    path: Path,
    value: unknown,
    options?: O,
  ): Of<"set"> & Pick<O, "onSuccess">;
  /** Sets `value` at the state root (same as `set("", value)`). */
  set<const O extends ChangeOptions = { onSuccess?: never }>(
    value: unknown,
    options?: O,
  ): Of<"set"> & Pick<O, "onSuccess">;
  /** Shallow-merges `value` into the object at `path`. */
  merge<const O extends ChangeOptions = { onSuccess?: never }>(
    path: Path,
    value: Record<string, unknown>,
    options?: O,
  ): Of<"merge"> & Pick<O, "onSuccess">;
  /** Shallow-merges `value` into the state root (same as `merge("", ...)`). */
  merge<const O extends ChangeOptions = { onSuccess?: never }>(
    value: Record<string, unknown>,
    options?: O,
  ): Of<"merge"> & Pick<O, "onSuccess">;
  /** Insert before index, or append at length. Invalid positions are no-ops. */
  insert<const O extends ChangeOptions = { onSuccess?: never }>(
    path: Path,
    index: number,
    value: unknown,
    options?: O,
  ): Of<"insert"> & Pick<O, "onSuccess">;
  /** Move one row to its final zero-based index. Invalid positions are no-ops. */
  move<const O extends ChangeOptions = { onSuccess?: never }>(
    path: Path,
    from: number,
    to: number,
    options?: O,
  ): Of<"move"> & Pick<O, "onSuccess">;
  /** Removes the value at `path` (an array element is spliced out). */
  remove<const O extends ChangeOptions = { onSuccess?: never }>(
    path: Path,
    options?: O,
  ): Of<"remove"> & Pick<O, "onSuccess">;
  /**
   * Drafts the component's stored slice or an existing relative `path`.
   * A missing target is skipped. Each change records one history entry
   * and sends at most one answer, however many fields it touches.
   * Untouched branches keep their references (structural sharing), and a
   * recipe that changes nothing answers nothing.
   */
  update<S>(recipe: (draft: S) => void): UpdateEffect & { onSuccess?: never };
  update<S, const O extends UpdateOptions = UpdateOptions>(
    recipe: (draft: S) => void,
    options?: O,
  ): UpdateEffect & Pick<O, "onSuccess">;
  /** Reverts the last `steps` recorded changes (default 1). */
  undo<const O extends ChangeOptions = { onSuccess?: never }>(
    steps?: number,
    options?: O,
  ): Of<"undo"> & Pick<O, "onSuccess">;
  /** Reverts every change recorded after `timestamp`. */
  restoreTo<const O extends ChangeOptions = { onSuccess?: never }>(
    timestamp: number,
    options?: O,
  ): Of<"restoreTo"> & Pick<O, "onSuccess">;
}

/**
 * Application code reads `store.set(...)` instead of spelling out
 * `{ plugin: "store", type: "set", ... }`.
 *
 * ```ts
 * import { storeEffector as store } from "@pavlus/client/plugins/store";
 *
 * return [store.set("user.name", "Ann"), store.remove("draft")];
 * ```
 */
type MaybePathed =
  | [path: Path, value: unknown, options?: ChangeOptions]
  | [value: unknown, options?: ChangeOptions];

// Matches TS overload order: a string/array first argument with a second
// argument present is a path; anything else writes the first argument to
// the root. An array value at the root needs the explicit `set("", ...)`.
const resolve = (
  args: MaybePathed,
): [Path, unknown, ChangeOptions | undefined] =>
  args.length >= 2 && (typeof args[0] === "string" || Array.isArray(args[0]))
    ? [args[0] as Path, args[1], args[2] as ChangeOptions | undefined]
    : ["", args[0], args[1] as ChangeOptions | undefined];

export const storeEffector: StoreEffector = {
  set: ((...args: MaybePathed) => {
    const [path, value, options] = resolve(args);
    return {
      plugin: "store",
      type: "set",
      path,
      value,
      ...success(options),
    };
  }) as StoreEffector["set"],
  merge: ((...args: MaybePathed) => {
    const [path, value, options] = resolve(args);
    return {
      plugin: "store",
      type: "merge",
      path,
      value,
      ...success(options),
    };
  }) as StoreEffector["merge"],
  insert: ((
    path: Path,
    index: number,
    value: unknown,
    options?: ChangeOptions,
  ) => ({
    plugin: "store",
    type: "insert",
    path,
    index,
    value,
    ...success(options),
  })) as StoreEffector["insert"],
  move: ((path: Path, from: number, to: number, options?: ChangeOptions) => ({
    plugin: "store",
    type: "move",
    path,
    from,
    to,
    ...success(options),
  })) as StoreEffector["move"],
  remove: ((path: Path, options?: ChangeOptions) => ({
    plugin: "store",
    type: "remove",
    path,
    ...success(options),
  })) as StoreEffector["remove"],
  update: (<S>(
    recipe: (draft: S) => void,
    options?: UpdateOptions,
  ): UpdateEffect => ({
    plugin: "store",
    type: "update",
    ...(options?.path === undefined ? {} : { path: options.path }),
    recipe: recipe as (draft: never) => void,
    ...success(options),
  })) as StoreEffector["update"],
  undo: ((steps?: number, options?: ChangeOptions) => ({
    plugin: "store",
    type: "undo",
    ...(steps === undefined ? {} : { steps }),
    ...success(options),
  })) as StoreEffector["undo"],
  restoreTo: ((timestamp: number, options?: ChangeOptions) => ({
    plugin: "store",
    type: "restoreTo",
    timestamp,
    ...success(options),
  })) as StoreEffector["restoreTo"],
};
