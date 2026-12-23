export default function createApp(app) {
  const plugins = new Map();
  const queue = [];

  function dispatch(message, context) {
    // Queue replies until all effects of this message have run.
    if (queue.push([message, context]) > 1) return;
    try {
      for (const [msg, ctx] of queue) {
        for (const effect of app(msg)) {
          const plugin = plugins.get(effect.plugin);
          if (!plugin) throw Error("Inactive plugin: " + effect.plugin);
          plugin.handle(effect, ctx);
        }
      }
    } finally {
      queue.length = 0;
    }
  }

  function use(plugin, context) {
    const { name } = plugin;
    if (plugins.has(name)) throw Error("Duplicate plugin: " + name);
    plugins.set(name, plugin);
    let active = true;
    function remove() {
      if (!active) return;
      active = false;
      plugins.delete(name);
      plugin.dispose?.();
    }
    try {
      plugin.init?.({ ...context, dispatch: (...args) => active && dispatch(...args) });
    } catch (error) {
      remove();
      throw error;
    }
    return remove;
  }

  return { dispatch, use };
}
