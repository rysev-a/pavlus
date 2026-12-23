import type { Dispatch, Effect, Message, PluginMap } from "@pavlus/core";

/** One boundary in a composed handler. Only app-owned resources have lifetimes. */
export interface Boundary {
  name: string;
  select(state: any): unknown;
  active?(state: any): boolean;
  signal?: AbortSignal;
  /** Immutable field that controls lifetime. Omit for arbitrary predicates. */
  branch?: { key: string; collection: boolean };
}

const owner = Symbol("pavlus.owner");
type Owned = Effect & { [owner]?: Boundary[] };

// Scope information follows object spreads in effect postprocessors. Keep it
// off standalone pure handler results, serialized effects and plugin inputs.
export interface Evaluation {
  handled?: boolean;
  visitChild?: VisitChild;
  plugins?: PluginMap;
}
let current: Evaluation | undefined;

export type VisitChild = <S>(
  name: string,
  message: Message,
  state: S,
  subject?: unknown,
) => (((effects: Effect[]) => Effect[]) & { state: S }) | undefined;

/** Scoped to this synchronous call, including when another app runs inside it. */
export function visitChild<S>(
  name: string,
  message: Message,
  state: S,
  subject?: unknown,
) {
  return current?.visitChild?.(name, message, state, subject);
}

export function scopeEffect(effect: Effect, boundary: Boundary): Effect {
  if (current) {
    const out = effect as Owned;
    out[owner] = [boundary, ...(out[owner] ?? [])];
  }
  return effect;
}

/** Report actual handler selection. Returning [] can be intentional. */
export function markHandled(handled: boolean): void {
  if (current) current.handled ||= handled;
}

/** Resolve against the current app, including late plugins. */
export function declaredReplies(name: string) {
  return current?.plugins?.[name]?.replies;
}

export function evaluate(run: () => Effect[], call: Evaluation) {
  const parent = current;
  current = call;
  try {
    return run();
  } finally {
    current = parent;
  }
}

export function ownership(effect: Owned) {
  return effect[owner];
}

export function plain(effect: Owned): Effect {
  if (!effect[owner]) return effect;
  const { [owner]: _, ...copy } = effect;
  return copy as Effect;
}

export function createScopes() {
  const root = new AbortController();
  type Group = { id: string; keys: string[]; names: Set<string> };
  const live = new Map<
    string,
    { controller: AbortController; path: Boundary[]; group: Group }
  >();

  // Index scopes once at acquisition. A write to a sibling field must
  // not iterate all the rows in a structurally shared collection.
  const groups = new Map<string, Group>();
  function groupFor(path: Boundary[]) {
    const keys: string[] = [];
    // Predicates can depend on any field, even outside the selected slice.
    if (path.every((boundary) => boundary.branch)) {
      for (const boundary of path) {
        const { key, collection } = boundary.branch!;
        keys.push(key);
        if (collection) break;
      }
    }
    const id = JSON.stringify(keys);
    let group = groups.get(id);
    if (!group) groups.set(id, (group = { id, keys, names: new Set() }));
    return group;
  }

  function release(name: string) {
    const scope = live.get(name);
    if (!scope) return;
    live.delete(name);
    const { group } = scope;
    group.names.delete(name);
    if (!group.names.size) groups.delete(group.id);
    scope.controller.abort();
  }

  function acquire(path: Boundary[]) {
    const name = path.map((b) => b.name).join(".");
    const existing = live.get(name);
    if (existing) return { scope: name, signal: existing.controller.signal };
    const controller = new AbortController();
    const { signal } = controller;
    const group = groupFor(path);
    group.names.add(name);
    live.set(name, { controller, path, group });
    for (const boundary of path) {
      if (!boundary.signal) continue;
      if (boundary.signal.aborted) {
        release(name);
        break;
      }
      boundary.signal.addEventListener("abort", () => release(name), {
        once: true,
        signal,
      });
    }
    return { scope: name, signal, created: true };
  }

  function check(name: string, path: Boundary[], state: unknown) {
    let parent = state;
    for (let i = 0; i < path.length; i++) {
      const boundary = path[i];
      if (boundary.active && !boundary.active(parent)) {
        release(name);
        return;
      }
      if (i + 1 < path.length) parent = boundary.select(parent);
    }
  }

  function unchanged(keys: string[], previous: any, next: any) {
    for (const key of keys) {
      previous = previous?.[key];
      next = next?.[key];
      if (Object.is(previous, next)) return true;
      if (previous == null || next == null) return false;
    }
    return false;
  }

  function reconcile(previous: unknown, state: unknown, created?: string) {
    for (const { keys, names } of groups.values()) {
      if (unchanged(keys, previous, state)) {
        if (created && names.has(created))
          check(created, live.get(created)!.path, state);
        continue;
      }
      for (const name of names) check(name, live.get(name)!.path, state);
    }
  }

  function releaseScope(prefix: string) {
    for (const name of live.keys())
      if (name === prefix || name.startsWith(prefix + ".")) release(name);
  }

  // Scope lifetimes follow individual writes, even when one message removes
  // and re-enters the same child before the next message.
  let previousState: unknown;
  function sync(state: unknown, lifetime?: ReturnType<typeof acquire>) {
    const created =
      lifetime?.created && !lifetime.signal.aborted
        ? lifetime.scope
        : undefined;
    if (previousState !== state) {
      const previous = previousState;
      previousState = state;
      if (live.size) reconcile(previous, state, created);
    } else if (created !== undefined) {
      // A leave handler can run after the route has already changed.
      const entry = live.get(created);
      if (entry) check(created, entry.path, state);
    }
  }

  return {
    get size() {
      return live.size;
    },
    signal: root.signal,
    acquire,
    sync,
    releaseScope,
    rollback() {
      for (const name of live.keys()) release(name);
      root.abort();
    },
  };
}

// A timer or HTTP request can release resources as soon as its owner leaves.
// These weak keys hold no state, application instance, or callable capabilities.
type Lifetime = { signal: AbortSignal; scope: string };
const lifetimes = new WeakMap<Dispatch, Lifetime>();
export function scopedDispatch(
  dispatch: Dispatch,
  signal: AbortSignal,
  scope: string,
): Dispatch {
  lifetimes.set(dispatch, { signal, scope });
  return dispatch;
}
export function lifetimeOf(dispatch?: Dispatch) {
  return dispatch && lifetimes.get(dispatch);
}
