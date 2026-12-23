import { Plugins } from "./plugins.ts";
import type { AppFn, Effect, Message, Plugin, PluginMap } from "./types.ts";

export class Engine implements EngineHandle {
  protected readonly app: AppFn;
  protected readonly plugins: Plugins;
  private readonly queue: Message[] = [];
  private readonly limit: number;
  private running = false;
  private started = false;
  private startupFailure?: { error: unknown };

  constructor(app: AppFn, plugins: PluginMap, options: EngineOptions = {}) {
    this.app = app;
    this.limit = options.maxMessagesPerTick ?? 10_000;
    this.plugins = new Plugins(plugins, this.dispatch);
  }

  /** Start explicitly for plugins that listen for outside events. */
  start(init?: Message): this {
    this.initPlugins(init);
    return this;
  }

  protected initPlugins(init?: Message): void {
    if (this.started) return;
    if (this.startupFailure) throw this.startupFailure.error;
    this.started = true;
    try {
      this.plugins.start(init && (() => this.dispatch(init)));
    } catch (error) {
      // Startup rollback cleared the registry. This instance cannot be reused.
      this.started = false;
      this.startupFailure = { error };
      throw error;
    }
  }

  dispatch = (message: Message): void => {
    if (!this.started) this.initPlugins();
    if (this.plugins.pending) {
      this.plugins.pending.push(() => this.dispatch(message));
      return;
    }
    this.queue.push(message);
    if (!this.running) this.processQueue();
  };

  private processQueue(): void {
    this.running = true;
    try {
      for (let head = 0; head < this.queue.length; head++) {
        if (head >= this.limit)
          throw new Error(
            `pavlus: more than ${this.limit} messages in one tick (message loop?)`,
          );
        this.handleMessage(this.queue[head]);
      }
    } finally {
      this.queue.length = 0;
      this.running = false;
    }
  }

  protected handleMessage(message: Message): void {
    const effects = this.app(this.plugins.inject(message));
    for (const effect of effects) this.plugins.handle(effect);
  }

  /** Explicit host operation, for example mounting a view. */
  perform = (effect: Effect): void => {
    if (!this.started) this.initPlugins();
    if (this.plugins.pending) {
      this.plugins.pending.push(() => this.perform(effect));
      return;
    }
    if (this.running) return this.plugins.handle(effect);

    // Direct effects can also send replies. Finish the effect before dispatching them.
    this.running = true;
    try {
      this.plugins.handle(effect);
    } catch (error) {
      this.queue.length = 0;
      throw error;
    } finally {
      this.running = false;
    }
    if (this.queue.length) this.processQueue();
  };

  /** A lazy screen can install its plugin on arrival and remove it on exit. */
  use = (name: string, plugin: Plugin<any>): (() => void) => {
    if (!this.started) this.initPlugins();
    return this.plugins.use(name, plugin);
  };
}

export interface EngineOptions {
  maxMessagesPerTick?: number;
}

/** Controls returned by createApp. The developer supplies the pure AppFn. */
export interface EngineHandle {
  dispatch(message: Message): void;
  /** Add a plugin after startup. Call the returned function to remove it. */
  use(name: string, plugin: Plugin<any>): () => void;
  /** Run a plugin effect directly, for example to mount the initial view. */
  perform(effect: Effect): void;
}
