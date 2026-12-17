import type {
  Effect,
  Message,
  Diagnostic,
  ReplySource,
  StepTrace,
  HandlerVisit,
  ObserveHandler,
} from "./types.ts";

/** One boundary in a composed handler. Only app-owned resources have lifetimes. */
export interface Boundary {
  name: string;
  select(state: any): unknown;
  active?(state: any): boolean;
  signal?: AbortSignal;
}

const owner = Symbol("pavlus.owner");
type Owned = Effect & { [owner]?: Boundary[] };

// Scope information follows object spreads in effect postprocessors. Keep it
// off standalone pure handler results, serialized effects and plugin inputs.
interface Evaluation {
  handled?: boolean;
  trace?: StepTrace;
  path?: string;
  observe?: ObserveHandler;
}
let current: Evaluation | undefined;

/** Scoped to the current synchronous evaluation, even with multiple apps on a page. */
export function traceChild<S>(name: string, message: Message, state: S) {
  const evaluation = current;
  const visits = evaluation?.trace?.visits;
  if (!evaluation || !visits || visits.length >= 500) return;
  const parent = evaluation.path;
  const path = parent ? parent + "." + name : name;
  evaluation.path = path;
  const visit: HandlerVisit = { kind: "in", path, message, state };
  visits.push(visit);
  const handler = evaluation.observe?.(visit);
  const finish = (effects: Effect[]) => {
    const result = handler ? handler.finish(effects) : effects;
    visits.push({ kind: "out", path, effects: result });
    evaluation.path = parent;
    return result;
  };
  finish.state = handler ? (handler.state as S) : state;
  return finish;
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

export function evaluate(
  run: () => Effect[],
  message: Message,
  diagnose?: (event: Diagnostic) => void,
  source?: ReplySource,
  trace?: StepTrace,
  observe?: ObserveHandler,
) {
  const parent = current;
  const call: Evaluation = { trace, observe };
  current = call;
  try {
    const effects = run();
    if (call.handled === false && !effects.length)
      diagnose?.({
        type: "unhandled-message",
        messageId: message.id,
        ...(source && { source }),
      });
    return effects;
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
  const live = new Map<
    string,
    { controller: AbortController; path: Boundary[] }
  >();

  function release(name: string) {
    const scope = live.get(name);
    if (!scope) return;
    live.delete(name);
    scope.controller.abort();
  }

  function acquire(path: Boundary[]) {
    const name = path.map((b) => b.name).join(".");
    const existing = live.get(name);
    if (existing) return { scope: name, signal: existing.controller.signal };
    const controller = new AbortController();
    const { signal } = controller;
    live.set(name, { controller, path });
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

  function reconcile(state: unknown) {
    for (const [name, { path }] of live) check(name, path, state);
  }

  function releaseScope(prefix: string) {
    for (const name of live.keys())
      if (name === prefix || name.startsWith(prefix + ".")) release(name);
  }

  return {
    get size() {
      return live.size;
    },
    signal: root.signal,
    acquire,
    check,
    reconcile,
    releaseScope,
    dispose() {
      for (const name of live.keys()) release(name);
      root.abort();
    },
  };
}
