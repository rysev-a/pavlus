import {
  Engine,
  type Message,
  type Effect,
  type Plugin,
  type Dispatch,
  type EngineOptions,
  type PluginMap as CorePlugins,
} from "@pavlus/core";
import {
  createScopes,
  evaluate,
  scopedDispatch,
  plain,
  ownership,
  type Boundary,
} from "./scope.ts";

export type AppFn<S = any> = (message: Message, state: S) => Effect[];
export interface StatefulPlugin<
  S,
  E extends { plugin: string; type: string } = Effect,
> extends Plugin<E> {
  getState(): S;
}
export type PluginMap = Readonly<
  Record<string, Plugin<any> | StatefulPlugin<any, any>>
>;
export interface HostContext {
  signal?: AbortSignal;
}

// Each dispatch gets its own metadata, even when a plugin reuses a message.
const reply = Symbol("host reply");
interface HostMessage extends Message {
  [reply]?: { message: Message; context: HostContext };
}

export interface HostOptions<S> extends EngineOptions {
  getState?: () => S;
}

export function stateProvider<S>(plugins: PluginMap) {
  return Object.values(plugins).find(
    (plugin): plugin is StatefulPlugin<S, any> =>
      "getState" in plugin && typeof plugin.getState === "function",
  );
}

/** The component host adds state selection and child cancellation to the queue. */
export class HostEngine<S = unknown> extends Engine {
  readonly getState: () => S;
  protected readonly scopes = createScopes();
  protected readonly handler: AppFn<S>;
  constructor(
    handler: AppFn<S>,
    plugins: PluginMap,
    options: HostOptions<S> = {},
  ) {
    const read = options.getState ?? stateReader<S>(plugins);
    super((message) => handler(message, read()), plugins, options);
    this.handler = handler;
    this.getState = read;
    scopedDispatch(this.dispatch, this.scopes.signal, "");
    this.plugins.handle = (effect) => {
      if (this.scopes.size) this.scopes.sync(this.getState());
      this.applyOwned(effect);
    };
  }

  protected override initPlugins(init?: Message) {
    try {
      super.initPlugins(init);
    } catch (error) {
      this.scopes.rollback();
      throw error;
    }
  }

  protected dispatchReply(message: Message, context: HostContext) {
    const item: HostMessage = { id: message.id, [reply]: { message, context } };
    this.dispatch(item);
  }

  protected override handleMessage(item: HostMessage) {
    const message = item[reply]?.message ?? item;
    const context = item[reply]?.context ?? {};
    if (context.signal?.aborted) return;
    const input = this.plugins.inject(message);
    const state = this.getState();
    this.scopes.sync(state);
    if (!context.signal?.aborted) this.runHandler(input, state, context);
  }

  // One message in, zero or more effects out. evaluate tracks child ownership.
  protected runHandler(
    message: Message,
    state: S,
    _context: HostContext,
  ): void {
    const app = this.handler;
    const effects = evaluate(() => app(message, state), {
      plugins: this.plugins.registry,
    });
    for (const effect of effects) {
      this.applyOwned(plain(effect), ownership(effect));
    }
  }

  protected applyOwned(
    effect: Effect,
    // Parent to child, for example shop → editor. Root effects have no path.
    path?: Boundary[],
    deliver = this.handle,
  ): void {
    const plugin = this.plugins.registry[effect.plugin];
    if (!plugin)
      throw new Error(
        `pavlus: no plugin "${effect.plugin}" for effect "${effect.type}"`,
      );
    const lifetime = path && this.scopes.acquire(path);
    const signal = lifetime?.signal;
    if (signal?.aborted) return;
    try {
      deliver.call(this, plugin, effect, signal, lifetime?.scope);
    } finally {
      // A child may have disappeared even if a later operation failed.
      if (this.scopes.size) this.scopes.sync(this.getState(), lifetime);
    }
  }

  protected handle(
    plugin: Plugin<any>,
    effect: Effect,
    signal?: AbortSignal,
    scope?: string,
  ): void {
    plugin.handle(effect, this.reply(effect.plugin, signal, scope));
  }

  protected reply(
    _name: string,
    signal = this.scopes.signal,
    scope = "",
  ): Dispatch {
    if (signal === this.scopes.signal) return this.dispatch;
    return scopedDispatch(
      (message) => this.dispatchReply(message, { signal }),
      signal,
      scope,
    );
  }

  releaseScope = (path: string) => this.scopes.releaseScope(path);
}

function stateReader<S>(plugins: CorePlugins) {
  const provider = stateProvider<S>(plugins);
  return () => provider?.getState() as S;
}
