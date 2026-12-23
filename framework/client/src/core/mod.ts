import type {
  TypedEngineHandle as TypedCoreHandle,
  Effect,
  EngineHandle as CoreHandle,
} from "@pavlus/core";
import {
  type TypedHandler,
  createEngine,
  type ObservedAppOptions,
} from "@pavlus/devtools";
import { type ComponentLike, toHandler, viewOf } from "../component/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";

export * from "@pavlus/core";
export {
  defineHandlers,
  type Handlers,
  type TypedHandler,
  type AppFn,
  type StatefulPlugin,
  type PluginMap,
  lifetimeOf,
  scopeEffect,
} from "@pavlus/devtools";
// Only the browser host owns the mounted interface and its cleanup.
export interface EngineHandle extends CoreHandle {
  dispose(): void;
  releaseScope(path: string): void;
}
export type App = EngineHandle;
export type TypedEngineHandle<M, E extends Effect> = TypedCoreHandle<M, E> &
  Pick<EngineHandle, "dispose" | "releaseScope">;
export type TypedApp<M, E extends Effect> = TypedEngineHandle<M, E>;
export type { Diagnostic, StepTrace } from "@pavlus/devtools";

export interface CreateAppOptions<S>
  extends Omit<ObservedAppOptions<S>, "app"> {
  /** Client components can expose a view alongside their dispatch method. */
  app: ComponentLike<S>;
  /**
   * Where to render the application: a CSS selector or an element. Needs the
   * dom plugin and an `app` that is a component with a `view`. Once in the
   * DOM, the message `mounted` is dispatched (a component with `routing`
   * starts listening to the router on it). What is painted after that is up
   * to the application: a component paints itself in a handler (usually
   * `paint`, the answer of a store write) by diffing its own view and
   * returning `DomPlugin.update(patches)`.
   */
  mount?: string | Element;
}

/**
 * Wires the pure application to its plugins, then mounts its view.
 *
 * Messages are processed strictly one at a time. For each message the core
 * calls `app(message, state)` and hands the resulting effects to the plugins
 * in order. A handler can request a paint in the same list of effects
 * or on a later message, such as a successful store write.
 */
export function createApp<M, S, E extends Effect>(
  opts: Omit<CreateAppOptions<S>, "app" | "init"> & {
    app: TypedHandler<M, S, E>;
    init?: Parameters<TypedEngineHandle<M, E>["dispatch"]>[0];
  },
): TypedEngineHandle<M, E>;
export function createApp<S = unknown>(opts: CreateAppOptions<S>): EngineHandle;
export function createApp<S = unknown>(
  opts: CreateAppOptions<S>,
): EngineHandle {
  // the core initialises the plugins; `init` waits until the view is mounted
  // (the original order: init plugins, mount, then dispatch `init`)
  const { app: component, mount, init, ...rest } = opts;
  const handler = toHandler(component);
  let mounted = true;
  const engine = createEngine<S>({
    ...rest,
    app: (message, state) => (mounted ? handler(message, state) : []),
  });
  const cleanups = new Set(
    Object.values(rest.plugins).map((plugin) => () => plugin.dispose?.()),
  );
  function dispose() {
    if (!mounted) return;
    mounted = false;
    const errors: unknown[] = [];
    for (const cleanup of [...cleanups].reverse()) {
      try {
        cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    cleanups.clear();
    if (errors.length === 1) throw errors[0];
    if (errors.length)
      throw new AggregateError(errors, "pavlus: client cleanup failed");
  }
  // Only view drivers need a snapshot for mount and explicit commits.
  function bindView(plugin: CreateAppOptions<S>["plugins"][string]) {
    if (
      plugin &&
      "bindState" in plugin &&
      typeof plugin.bindState === "function"
    )
      plugin.bindState(engine.getState);
  }
  if (Object.hasOwn(rest.plugins, "dom")) bindView(rest.plugins.dom);
  engine.start();
  try {
    if (mount !== undefined) {
      const view = viewOf(component as Parameters<typeof viewOf>[0]);
      if (!view) {
        throw new Error(
          "pavlus: `mount` needs an `app` that is a component with a `view`",
        );
      }
      if (!Object.hasOwn(rest.plugins, "dom")) {
        throw new Error(
          "pavlus: `mount` needs the dom plugin (new DomPlugin())",
        );
      }
      engine.perform(DomPlugin.mount(mount, view, { onMounted: "mounted" }));
    }
    if (init) engine.dispatch(init);
    return {
      dispatch: engine.dispatch,
      perform(effect) {
        if (mounted) engine.perform(effect);
      },
      dispose,
      releaseScope: engine.releaseScope,
      use(name, plugin) {
        if (!mounted) throw new Error("pavlus: client unmounted");
        if (name === "dom") bindView(plugin);
        const remove = engine.use(name, plugin);
        if (!mounted) remove();
        else cleanups.add(remove);
        return () => {
          cleanups.delete(remove);
          remove();
        };
      },
    };
  } catch (error) {
    try {
      dispose();
    } catch {
      /* Preserve the mount or init error. */
    }
    throw error;
  }
}
