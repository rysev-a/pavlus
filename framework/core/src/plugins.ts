import type { Message, Dispatch, Plugin, PluginMap, Effect } from "./types.ts";
type AnyPlugin = Plugin<any>;

export class Plugins {
  readonly registry: Record<string, AnyPlugin>;
  private readonly injectors = new Map<string, AnyPlugin>();
  private readonly initialKeys: string[];
  private readonly late = new Map<string, () => void>();
  private readonly dispatch: Dispatch;
  pending?: (() => void)[];

  constructor(plugins: PluginMap, dispatch: Dispatch) {
    this.dispatch = dispatch;
    if (
      !plugins ||
      typeof plugins !== "object" ||
      Array.isArray(plugins) ||
      plugins instanceof Map
    )
      throw new TypeError(
        "pavlus: pass plugins as an object, e.g. { store, dom }",
      );
    // Own the registrations, not the plugin instances. Only explicit keys route effects.
    this.registry = Object.assign(Object.create(null), plugins);
    this.initialKeys = Object.keys(this.registry);
    for (const name of this.initialKeys) {
      const plugin = this.registry[name];
      if (plugin.injectMessage) this.injectors.set(name, plugin);
    }
  }

  init(_name: string, plugin: AnyPlugin) {
    plugin.init?.(this.dispatch);
  }

  handle(effect: Effect) {
    const plugin = this.registry[effect.plugin];
    if (!plugin)
      throw new Error(
        `pavlus: no plugin "${effect.plugin}" for effect "${effect.type}"`,
      );
    plugin.handle(effect, this.dispatch);
  }

  inject(message: Message): Message {
    if (!this.injectors.size) return message;
    const injected = Object.create(null);
    for (const [name, plugin] of this.injectors)
      injected[name] = plugin.injectMessage!(message);
    return { ...message, injected };
  }

  // Only release messages from init after the whole registration succeeds.
  private initialize(start: () => void) {
    const parent = this.pending;
    const work: (() => void)[] = [];
    this.pending = work;
    try {
      start();
    } finally {
      this.pending = parent;
    }
    for (const run of work) {
      if (parent) parent.push(run);
      else run();
    }
  }

  start(init?: () => void) {
    const started: AnyPlugin[] = [];
    try {
      this.initialize(() => {
        for (const name of this.initialKeys) {
          const plugin = this.registry[name];
          started.push(plugin);
          this.init(name, plugin);
        }
      });
      init?.();
    } catch (error) {
      this.rollback(started);
      throw error;
    }
  }

  use(name: string, plugin: AnyPlugin) {
    if (typeof name !== "string" || typeof plugin?.handle !== "function")
      throw new TypeError(
        "pavlus: use(name, plugin) expects a key and a plugin",
      );
    if (Object.hasOwn(this.registry, name))
      throw new Error(`pavlus: duplicate plugin "${name}"`);
    this.registry[name] = plugin;
    if (plugin.injectMessage) this.injectors.set(name, plugin);
    const remove = () => {
      if (this.late.get(name) !== remove) return;
      delete this.registry[name];
      this.late.delete(name);
      this.injectors.delete(name);
      plugin.dispose?.();
    };
    this.late.set(name, remove);
    try {
      this.initialize(() => this.init(name, plugin));
    } catch (error) {
      try {
        remove();
      } catch {
        // Preserve the initialization error.
      }
      throw error;
    }
    return remove;
  }

  private rollback(started: AnyPlugin[]) {
    for (const name of this.late.keys()) {
      started.push(this.registry[name]);
    }
    this.late.clear();
    this.injectors.clear();
    for (const name of Object.keys(this.registry)) delete this.registry[name];
    for (const plugin of started.reverse()) {
      try {
        plugin.dispose?.();
      } catch {
        // Keep the original initialization error.
      }
    }
  }
}
