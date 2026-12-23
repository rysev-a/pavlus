import { markHandled, type AppFn, type PluginMap } from "@pavlus/devtools";
import { DomPlugin } from "../plugins/dom/mod.ts";
import {
  createStorePlugin,
  type StorePluginOptions,
} from "../plugins/store/mod.ts";
import type { View } from "../runtime/vnode.ts";

/**
 * Compile an explicit root handler table once, before mounting. Each named
 * render route appends one commit after its effects. No source inspection,
 * store subscription or implicit success message. Create one plan per mount.
 */
export function compileApp<S, K extends string>(
  options: {
    initial: S;
    view: View<NoInfer<S>>;
    handlers: Record<K, AppFn<S>>;
    render: readonly NoInfer<K>[];
    history?: Pick<StorePluginOptions, "maxHistory" | "now">;
    plugins?: PluginMap;
  },
  // Emitted by the application compiler.
  bind?: (
    handlers: Record<K, AppFn<S>>,
    commit: typeof withCommit<S>,
  ) => (id: string) => AppFn<S> | undefined,
) {
  const store = createStorePlugin(options.initial, {
    ...options.history,
    trackChanges: true,
  });
  const dom = new DomPlugin({ changesBetween: store.takeChanges });
  const lookup = bind
    ? bind(options.handlers, withCommit)
    : runtimeRoutes(options.handlers, options.render);
  const app = {
    view: options.view,
    dispatch(message: Parameters<AppFn<S>>[0], state: S) {
      const run = lookup(message.id);
      markHandled(!!run);
      return run ? run(message, state) : [];
    },
  };
  for (const name of ["store", "dom"]) {
    if (options.plugins && Object.hasOwn(options.plugins, name))
      throw new Error(`pavlus: duplicate plugin "${name}"`);
  }
  return { app, store, plugins: { store, dom, ...options.plugins } };
}

function withCommit<S>(handler: AppFn<S>): AppFn<S> {
  return (message, state) => {
    const effects = handler(message, state);
    return effects.length ? [...effects, DomPlugin.commit()] : effects;
  };
}

function runtimeRoutes<S, K extends string>(
  handlers: Record<K, AppFn<S>>,
  keys: readonly K[],
) {
  const routes = new Map<string, AppFn<S>>();
  const render = new Set(keys);
  for (const key of Object.keys(handlers) as K[]) {
    const handler = handlers[key];
    routes.set(key, render.has(key) ? withCommit(handler) : handler);
  }
  for (const key of render)
    if (!routes.has(key)) throw Error("Unknown render handler: " + key);
  return (id: string) => routes.get(id);
}
