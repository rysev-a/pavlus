// The message loop and plugin contract shared by browsers, servers and workers.

export * from "./engine.ts";
export * from "./types.ts";
export * from "./typed.ts";

import { Engine, type EngineHandle, type EngineOptions } from "./engine.ts";
import type { TypedHandler, TypedEngineHandle } from "./typed.ts";
import type { AppFn, Effect, Message, PluginMap } from "./types.ts";

export interface CreateAppOptions extends EngineOptions {
  app: AppFn;
  plugins: PluginMap;
  init?: Message;
}

/** Unstarted instance for hosts that wire dependencies before plugin init. */
export function createEngine(opts: CreateAppOptions): Engine {
  return new Engine(opts.app, opts.plugins, opts);
}

export function createApp<M, E extends Effect>(
  opts: Omit<CreateAppOptions, "app" | "init"> & {
    app: TypedHandler<M, E>;
    init?: Parameters<TypedEngineHandle<M, E>["dispatch"]>[0];
  },
): TypedEngineHandle<M, E>;
export function createApp(opts: CreateAppOptions): EngineHandle;
export function createApp(opts: CreateAppOptions): EngineHandle {
  return createEngine(opts).start(opts.init);
}
