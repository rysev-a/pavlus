import { HostEngine, type AppFn, type PluginMap } from "./host.ts";
import type { Message } from "@pavlus/core";
export * from "./host.ts";
export * from "./typed.ts";
export {
  lifetimeOf,
  scopeEffect,
  visitChild,
  markHandled,
  declaredReplies,
  type Boundary,
} from "./scope.ts";
import { DevEngine, type DevEngineOptions } from "./trace.ts";

export * from "./trace.ts";
export type * from "./types.ts";
export { debugInfo, forwardDispatch } from "./dispatch.ts";

export type ObservedAppOptions<S> = DevEngineOptions<S> & {
  app: AppFn<S>;
  plugins: PluginMap;
  init?: Message;
};

/** The browser and server opt into recording only when given an observer. */
export function createEngine<S>(opts: ObservedAppOptions<S>): HostEngine<S> {
  const Runtime = opts.onStep || opts.onDiagnostic ? DevEngine : HostEngine;
  return new Runtime(opts.app, opts.plugins, opts);
}

export function createApp<S = unknown>(opts: ObservedAppOptions<S>) {
  return createEngine(opts).start(opts.init);
}
