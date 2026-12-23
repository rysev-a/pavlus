import type { Dispatch } from "@pavlus/core";
import { lifetimeOf, scopedDispatch } from "./scope.ts";
import type { Diagnostic, EffectOrigin, InputDispatch } from "./types.ts";

interface DebugInfo {
  trace?: { origin?: EffectOrigin };
  messageId?: string;
  diagnose?: (event: Diagnostic) => void;
}

export const inputs = new WeakMap<Dispatch, DebugInfo>();

/** Optional metadata for instrumented event sources. Ordinary dispatchers have none. */
export function debugInfo(dispatch?: Dispatch) {
  return dispatch && inputs.get(dispatch);
}

/** Preserve the identity of an input when a host translates its messages. */
export function forwardDispatch(
  parent: Dispatch,
  forward: InputDispatch,
): Dispatch {
  const info = inputs.get(parent);
  if (info) inputs.set(forward, info);
  const lifetime = lifetimeOf(parent);
  if (lifetime) scopedDispatch(forward, lifetime.signal, lifetime.scope);
  return forward;
}
