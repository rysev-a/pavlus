import type { TypedHandler, TypedApp } from "./typed.ts";
// The isomorphic application loop: a queue, one call to the app, effects to
// plugins, then `onState` if the state identity changed. No DOM, no server —
// those are plugins; `mount` lives in the frontend package on top of this.
import { type ComponentLike, toHandler } from "./handler.ts";
import {
  createScopes,
  evaluate,
  ownership,
  plain,
  type Boundary,
} from "./scope.ts";
import type {
  Diagnostic,
  Effect,
  Message,
  Plugin,
  PluginContext,
  ReplySource,
  StepTrace,
  EffectOrigin,
  EffectObserver,
  ObserveHandler,
  EventOrigin,
  TraceInput,
  StatefulPlugin,
} from "./types.ts";

/** Inherit context without mutating reusable messages or effects. */
export function withContext<T extends Message | Effect>(
  source: Pick<Message, "ctx">,
  value: T,
): T {
  return source.ctx && !value.ctx ? { ...value, ctx: source.ctx } : value;
}

export interface CreateAppOptions<S> {
  /** The application: a function, an object with a `dispatch` method, or a class instance. */
  app: ComponentLike<S>;
  plugins: Plugin<any, any>[];
  /** Defaults to the first plugin that has a `getState()` (the store). */
  getState?: () => S;
  /** Message dispatched once all plugins are initialised. */
  init?: Message;
  /** Safety valve against message loops. */
  maxMessagesPerTick?: number;
  /** Opt-in development diagnostics. */
  onDiagnostic?: (event: Diagnostic) => void;
  /** Called for every processed message and its effects (logging, tests). */
  onStep?: ((
    message: Message,
    effects: Effect[],
    trace?: StepTrace,
  ) => void) & {
    trace?: boolean;
    observeHandler?: ObserveHandler;
    /** Let a recorder assign an origin to app.perform outside an app call. */
    direct?: (
      effect: Effect,
      observer: EffectObserver,
    ) => EffectOrigin | undefined;
  };
}

export interface App {
  dispatch(message: Message): void;
  /** Start a plugin after boot. The returned function removes this registration.
   * The original state provider stays fixed for the lifetime of the app. */
  use(plugin: Plugin<any, any>): () => void;
  /**
   * Applies an effect directly to its plugin, without going through the
   * application (mounting, devtools, tests): the plugin runs, and plugins
   * are notified if the state changed.
   */
  perform(effect: Effect): void;
  /** Release resources of a dynamically removed child and all its descendants. */
  releaseScope(path: string): void;
  dispose(): void;
}

/**
 * Wires the pure application to its plugins.
 *
 * Messages are processed strictly one at a time. For each message the core
 * calls `app(message, state)` and hands the resulting effects to the plugins
 * in order; when the state changed, the plugins hear about it through
 * `onState`. The core never touches the DOM or a socket: painting and writing
 * a response are effects like any other, computed by the application.
 */
export function createApp<M, S, E extends Effect>(
  opts: Omit<CreateAppOptions<S>, "app" | "init"> & {
    app: TypedHandler<M, S, E>;
    init?: Parameters<TypedApp<M, E>["dispatch"]>[0];
  },
): TypedApp<M, E>;
export function createApp<S = unknown>(opts: CreateAppOptions<S>): App;
export function createApp<S = unknown>(opts: CreateAppOptions<S>): App {
  const app = toHandler(opts.app);
  const byName = new Map<string, Plugin<any, any>>();
  for (const p of opts.plugins) {
    if (byName.has(p.name))
      throw new Error(`pavlus: duplicate plugin "${p.name}"`);
    byName.set(p.name, p);
  }
  const stateful = opts.plugins.find(
    (p): p is StatefulPlugin<S> =>
      typeof (p as StatefulPlugin<S>).getState === "function",
  );
  const getState =
    opts.getState ??
    (stateful ? () => stateful.getState() : () => undefined as S);
  const limit = opts.maxMessagesPerTick ?? 10_000;

  const scopes = createScopes();
  const registrations = new Map<
    string,
    {
      ctx: PluginContext<S>;
      abort(): void;
      child(signal: AbortSignal): AbortSignal;
    }
  >();
  let observed: S;
  let sequence = 0;
  const tracing = opts.onStep?.trace;
  // A state observer may attach new listeners. Only attribute its batch
  // to a writer when the built-in provider received one unambiguous effect.
  let writer: EffectOrigin | undefined | null;
  const queue: {
    message: Message;
    signal?: AbortSignal;
    source?: ReplySource;
    cause?: EffectOrigin;
    event?: EventOrigin;
  }[] = [];
  let running = false;
  let pendingStateCheck = false;
  let disposed = false;
  // init() is synchronous. Keep both kinds of work in call order until
  // every plugin in this registration has finished starting.
  let pendingInit: (() => void)[] | undefined;
  function initialize(start: () => void) {
    const parent = pendingInit;
    const pending: (() => void)[] = [];
    pendingInit = pending;
    try {
      start();
    } finally {
      pendingInit = parent;
    }
    for (const run of pending) {
      if (parent) parent.push(run);
      else run();
    }
  }

  // Plugin input is diagnostic metadata only. The same queue, lifecycle,
  // context propagation and application message are used with tracing off.
  function inputOrigin(
    plugin: string,
    input?: TraceInput,
    effect?: EffectOrigin,
  ): EventOrigin | undefined {
    if (!tracing || !input) return;
    const { subscription, type, label, detail } = input;
    return {
      type,
      ...(label !== undefined && { label }),
      ...(detail && { detail: { ...detail } }),
      plugin,
      registeredBy: subscription === true ? effect : subscription,
    };
  }
  const ctx: PluginContext<S> = {
    dispatch: (message) => dispatch(message),
    getState,
    dispatchEffect: (effect) => perform(effect),
    scope: "",
    signal: scopes.signal,
    diagnose: opts.onDiagnostic,
  };

  function applyEffect(
    effect: Effect,
    path?: Boundary[],
    messageId?: string,
    cause?: EffectOrigin,
    observer?: EffectObserver,
  ): void {
    const plugin = byName.get(effect.plugin);
    if (!plugin) {
      throw new Error(
        `pavlus: no plugin "${effect.plugin}" for effect "${effect.type}"`,
      );
    }
    pendingStateCheck = true;
    const registration = registrations.get(effect.plugin);
    const lifetime = path
      ? scopes.acquire(path)
      : { signal: scopes.signal, scope: "" };
    const scope = lifetime.scope;
    const signal = registration?.ctx.signal
      ? path
        ? registration.child(lifetime.signal)
        : registration.ctx.signal
      : lifetime.signal;
    if (signal.aborted) return;
    if (tracing && !cause && messageId === undefined) {
      observer = {};
      cause = opts.onStep?.direct?.(effect, observer);
    }
    if (tracing && !opts.getState && plugin === stateful)
      writer = writer === undefined ? (cause ?? null) : null;
    const context: PluginContext<S> = {
      ...ctx,
      signal,
      scope,
      messageId,
      trace: tracing ? { origin: cause } : undefined,
      dispatch(reply, input) {
        dispatch(
          withContext(effect, reply),
          signal,
          opts.onDiagnostic
            ? {
                plugin: effect.plugin,
                type: effect.type,
                scope,
                messageId,
                ...(typeof effect.id === "string" && { id: effect.id }),
              }
            : undefined,
          input?.subscription ? undefined : cause,
          inputOrigin(effect.plugin, input, cause),
        );
      },
      dispatchEffect(child) {
        if (!signal.aborted) perform(withContext(effect, child), path, cause);
      },
    };
    // Measure exactly one returned effect, including synchronous delegation.
    // Replies run later, in their own message, even on a synchronous plugin.
    if (observer?.afterEffect && cause) {
      const before = getState();
      try {
        plugin.handle(effect, context);
      } finally {
        observer.afterEffect(cause.index, before, getState());
      }
    } else plugin.handle(effect, context);
    // A batch can remove and then re-enter the same address. Retire the
    // old lifetime before the next effect registers work there.
    if (!scopes.size) return;
    const next = getState();
    if (observed !== next) {
      const previous = observed;
      observed = next;
      scopes.reconcile(
        previous,
        next,
        "created" in lifetime ? scope : undefined,
      );
    } else if (path && "created" in lifetime && !lifetime.signal.aborted) {
      // A leave handler can run after the route has already changed.
      scopes.check(scope, path, next);
    }
  }

  function dispatch(
    message: Message,
    signal?: AbortSignal,
    source?: ReplySource,
    cause?: EffectOrigin,
    event?: EventOrigin,
  ): void {
    if (disposed || signal?.aborted) return;
    if (pendingInit) {
      pendingInit.push(() => dispatch(message, signal, source, cause, event));
      return;
    }
    queue.push({ message, signal, source, cause, event });
    if (!running) drain();
  }

  function perform(
    effect: Effect,
    path?: Boundary[],
    cause?: EffectOrigin,
  ): void {
    if (disposed) return;
    if (pendingInit) {
      pendingInit.push(() => perform(effect, path, cause));
      return;
    }
    // A plugin can delegate to another plugin within the current message.
    if (running) applyEffect(effect, path, undefined, cause);
    else drain(effect, path, cause);
  }

  function processMessage(
    msg: Message,
    state: S,
    source?: ReplySource,
    cause?: EffectOrigin,
    event?: EventOrigin,
  ): void {
    const trace: StepTrace | undefined = tracing
      ? {
          seq: ++sequence,
          event,
          cause,
          scopes: [],
          visits: [{ kind: "in", path: "", message: msg, state }],
        }
      : undefined;
    const observe = trace && opts.onStep?.observeHandler;
    const root = trace?.visits[0];
    const handler = root?.kind === "in" && observe?.(root);
    const produced = evaluate(
      () => {
        if (!handler) return app(msg, state);
        const result = app(msg, handler.state as S);
        return handler.finish(result);
      },
      msg,
      opts.onDiagnostic,
      source,
      trace,
      observe,
      byName,
    );
    const effects = produced.map((e) => withContext(msg, plain(e)));
    if (trace) {
      trace.scopes = produced.map(
        (e) =>
          ownership(e)
            ?.map((b) => b.name)
            .join(".") ?? "",
      );
      trace.visits.push({ kind: "out", path: "", effects });
      opts.onStep?.(msg, effects, trace);
    } else opts.onStep?.(msg, effects);
    try {
      for (let i = 0; i < effects.length; i++) {
        if (disposed) break;
        applyEffect(
          effects[i],
          ownership(produced[i]),
          msg.id,
          trace
            ? { seq: trace.seq, index: i, plugin: effects[i].plugin }
            : undefined,
          trace,
        );
      }
    } finally {
      trace?.after?.();
    }
  }

  // A direct effect and a message each form one batch. Synchronous replies
  // wait until every observer has seen the resulting state.
  function drain(
    initial?: Effect,
    path?: Boundary[],
    origin?: EffectOrigin,
  ): void {
    running = true;
    let state: S;
    const notify = () => {
      // An observer can perform another direct write. Finish each round
      // before delivering the next snapshot, then resume queued messages.
      let rounds = 0;
      while (pendingStateCheck && !disposed) {
        pendingStateCheck = false;
        const origin = writer ?? undefined;
        writer = undefined;
        const next = getState();
        if (next === state) return;
        if (++rounds > limit)
          throw new Error("pavlus: state notification loop");
        state = next;
        if (state !== observed) scopes.reconcile(observed, state);
        observed = state;
        let failure: { error: unknown } | undefined;
        for (const plugin of byName.values()) {
          if (disposed) break;
          try {
            if (plugin.onState) {
              const base = registrations.get(plugin.name)?.ctx ?? ctx;
              plugin.onState(
                next,
                tracing
                  ? pluginContext(plugin.name, base.signal!, origin)
                  : base,
              );
            }
          } catch (error) {
            failure ??= { error };
          }
        }
        if (failure) throw failure.error;
      }
    };

    try {
      state = getState();
      // A caller-supplied state provider can change between dispatches.
      if (scopes.size && state !== observed) scopes.reconcile(observed, state);
      observed = state;
      if (initial) {
        applyEffect(initial, path, undefined, origin);
        notify();
      }
      let count = 0;
      while (!disposed && queue.length) {
        if (++count > limit) {
          throw new Error(
            `pavlus: more than ${limit} messages in one tick (message loop?)`,
          );
        }
        const { message, signal, source, cause, event } = queue.shift()!;
        if (signal?.aborted) continue;
        pendingStateCheck = true;
        processMessage(message, state, source, cause, event);
        notify();
      }
    } catch (error) {
      // Earlier writes are committed, even if a later effect failed.
      try {
        notify();
      } catch {
        // A secondary observer failure must not mask the original error.
      }
      throw error;
    } finally {
      queue.length = 0;
      writer = undefined;
      pendingStateCheck = false;
      running = false;
    }
  }

  function pluginContext(
    name: string,
    signal: AbortSignal,
    origin?: EffectOrigin,
  ): PluginContext<S> {
    return {
      ...ctx,
      signal,
      trace: tracing ? { origin } : undefined,
      dispatch: (message, input) =>
        dispatch(
          message,
          signal,
          undefined,
          input?.subscription ? undefined : origin,
          inputOrigin(name, input, origin),
        ),
      dispatchEffect: (effect) => {
        if (!signal.aborted) perform(effect);
      },
    };
  }
  function dispose(plugins = [...byName.values()]) {
    if (disposed) return;
    disposed = true;
    scopes.dispose();
    for (const registration of registrations.values()) registration.abort();
    registrations.clear();
    byName.clear();
    const errors: unknown[] = [];
    for (const plugin of plugins.reverse()) {
      try {
        plugin.dispose?.();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length)
      throw new AggregateError(errors, "pavlus: plugin cleanup failed");
  }

  const started: Plugin<any, any>[] = [];
  try {
    initialize(() => {
      for (const p of byName.values()) {
        started.push(p);
        p.init?.(tracing ? pluginContext(p.name, scopes.signal) : ctx);
      }
    });
    if (opts.init) dispatch(opts.init);
  } catch (error) {
    try {
      dispose(started);
    } catch {
      /* Preserve the startup error. */
    }
    throw error;
  }

  return {
    dispatch: ctx.dispatch,
    perform: ctx.dispatchEffect,
    releaseScope: scopes.releaseScope,
    use(plugin) {
      if (disposed) throw new Error("pavlus: app disposed");
      const { name } = plugin;
      if (byName.has(name))
        throw new Error(`pavlus: duplicate plugin "${name}"`);
      byName.set(name, plugin);
      const controller = new AbortController();
      const { signal } = controller;
      const registration = pluginContext(name, signal);
      const children = new WeakMap<AbortSignal, AbortSignal>();
      registrations.set(name, {
        ctx: registration,
        abort: () => controller.abort(),
        child(parent) {
          let child = children.get(parent);
          if (!child)
            children.set(parent, (child = AbortSignal.any([parent, signal])));
          return child;
        },
      });
      let active = true;
      const remove = () => {
        if (!active || disposed) return;
        active = false;
        byName.delete(name);
        registrations.delete(name);
        controller.abort();
        plugin.dispose?.();
      };
      try {
        initialize(() => plugin.init?.(registration));
      } catch (error) {
        try {
          remove();
        } catch {
          /* Preserve the initialization error. */
        }
        throw error;
      }
      return remove;
    },
    dispose: () => dispose(),
  };
}
