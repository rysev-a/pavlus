import type { StatefulPlugin } from "@pavlus/devtools/host";
// The request slice: `state.requests[rid]` lives from the first message of a
// request to its end, `state.shared` is global. Pure effects change them.
import type { Effect, Message, Dispatch } from "@pavlus/core";
import { mergeAt, type Path, removeAt, segments, setAt } from "@pavlus/paths";
import { withContext } from "../../ctx.ts";

export type { Path };

export type RequestsEffect =
  | { plugin: "requests"; type: "req.set"; path: Path; value: unknown }
  | {
      plugin: "requests";
      type: "req.merge";
      value: Record<string, unknown>;
      path?: Path;
    }
  | { plugin: "requests"; type: "req.clear" }
  | { plugin: "requests"; type: "shared.set"; path: Path; value: unknown }
  /** Deletes the key at `path` from `state.shared` (a real removal, not `undefined`). */
  | { plugin: "requests"; type: "shared.remove"; path: Path }
  | {
      plugin: "requests";
      type: "shared.merge";
      path?: Path;
      value: Record<string, unknown>;
    }
  /** Root-level write (escape hatch for app state next to the two slices). */
  | { plugin: "requests"; type: "state.set"; path: Path; value: unknown }
  /** Dispatch `message` with the effect's ctx (used by `routed`). */
  | { plugin: "requests"; type: "dispatch"; message: Message }
  /** Delete the state slice for a completed request. */
  | { plugin: "requests"; type: "req.drop"; rid: string }
  /** Declare the request finished: dispatches `request.done` with its ctx. */
  | { plugin: "requests"; type: "done" };

export interface ServerState {
  requests: Record<string, Record<string, unknown>>;
  shared: Record<string, unknown>;
  [k: string]: unknown;
}

export interface RequestsPlugin<S extends ServerState = ServerState>
  extends StatefulPlugin<S, RequestsEffect> {
  /** Creates `state.requests[rid]` (idempotent). Called by the runtime. */
  open(rid: string): void;
  /** Deletes `state.requests[rid]`. Called by the runtime. */
  drop(rid: string): void;
  /** Rids that currently have a slice. */
  rids(): string[];
}

/**
 * Writes one request slice. The slice itself is replaced (never mutated), but
 * the `requests` map is updated IN PLACE and only the root is copied: with
 * hundreds of requests in flight, copying the map on every write costs more
 * than the rest of the request (measured: bench/). Nobody should hold on to
 * `state.requests` across messages; read `state.requests[rid]` when handling.
 */
function putSlice<S extends ServerState>(
  state: S,
  rid: string,
  slice: unknown,
): S {
  (state.requests as Record<string, unknown>)[rid] = slice;
  return { ...state };
}

/**
 * The state transition of an effect of this plugin (also used by the
 * `flow` test helper). Writes for a rid without a slice are ignored, so a
 * late effect of a finished request never resurrects it.
 */
export function applyRequestsEffect<S extends ServerState>(
  state: S,
  effect: Effect,
): S {
  if (effect.plugin !== "requests") return state;
  const e = effect as RequestsEffect;
  const rid = effect.ctx?.rid;
  switch (e.type) {
    case "req.set":
    case "req.merge": {
      if (typeof rid !== "string" || !(rid in state.requests)) return state;
      const path = segments(e.path ?? []);
      const slice =
        e.type === "req.set"
          ? setAt(state.requests[rid], path, e.value)
          : mergeAt(state.requests[rid], path, e.value);
      return putSlice(state, rid, slice);
    }
    case "req.clear": {
      if (typeof rid !== "string" || !(rid in state.requests)) return state;
      return putSlice(state, rid, {});
    }
    case "shared.set":
      return setAt(state, ["shared", ...segments(e.path)], e.value) as S;
    case "shared.remove":
      return removeAt(state, ["shared", ...segments(e.path)]) as S;
    case "shared.merge":
      return mergeAt(
        state,
        ["shared", ...segments(e.path ?? [])],
        e.value,
      ) as S;
    case "state.set": {
      const path = segments(e.path);
      if (path[0] === "requests" && path.length === 1) return state;
      return setAt(state, path, e.value) as S;
    }
    default:
      return state;
  }
}

/** Builders for the pure effects (the handler never writes state itself). */
export const requestsEffector = {
  set: (path: Path, value: unknown): RequestsEffect => ({
    plugin: "requests",
    type: "req.set",
    path,
    value,
  }),
  merge: (value: Record<string, unknown>, path?: Path): RequestsEffect => ({
    plugin: "requests",
    type: "req.merge",
    value,
    ...(path !== undefined && { path }),
  }),
  clear: (): RequestsEffect => ({ plugin: "requests", type: "req.clear" }),
  sharedSet: (path: Path, value: unknown): RequestsEffect => ({
    plugin: "requests",
    type: "shared.set",
    path,
    value,
  }),
  sharedRemove: (path: Path): RequestsEffect => ({
    plugin: "requests",
    type: "shared.remove",
    path,
  }),
  sharedMerge: (
    value: Record<string, unknown>,
    path?: Path,
  ): RequestsEffect => ({
    plugin: "requests",
    type: "shared.merge",
    value,
    ...(path !== undefined && { path }),
  }),
  dispatch: (message: Message): RequestsEffect => ({
    plugin: "requests",
    type: "dispatch",
    message,
  }),
  done: (): RequestsEffect => ({ plugin: "requests", type: "done" }),
};

/** `initial` may carry extra top-level state; `requests` and `shared` are added. */
export function createRequestsPlugin<S extends ServerState = ServerState>(
  initial: Partial<S> = {},
): RequestsPlugin<S> {
  let state = {
    ...initial,
    requests: {},
    shared: (initial as ServerState).shared ?? {},
  } as S;
  return {
    getState: () => state,
    open(rid) {
      if (rid in state.requests) return;
      state.requests[rid] = {}; // in place, see `putSlice`
    },
    drop(rid) {
      delete state.requests[rid];
    },
    rids: () => Object.keys(state.requests),
    handle(effect: RequestsEffect, dispatch: Dispatch) {
      switch (effect.type) {
        case "req.drop":
          return this.drop(effect.rid);
        case "dispatch":
          return dispatch(withContext(effect as Effect, effect.message));
        case "done": {
          const c = (effect as Effect).ctx;
          if (c) dispatch({ id: "request.done", ctx: c });
          return;
        }
        default:
          state = applyRequestsEffect(state, effect as Effect);
      }
    },
  };
}
