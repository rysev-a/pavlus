export function createApp({ app, plugins, init }) {
  const queue = [];
  let running = false;

  function dispatch(message) {
    queue.push(message);
    if (running) return;

    running = true;
    try {
      for (let head = 0; head < queue.length; head++) {
        if (head >= 10_000) throw new Error("Message loop?");
        const message = queue[head];
        const injected = Object.create(null);
        for (const [name, plugin] of Object.entries(plugins)) {
          if (plugin.injectMessage) injected[name] = plugin.injectMessage(message);
        }
        const effects = app({ ...message, injected });
        for (const effect of effects) {
          deliver(effect);
        }
      }
    } finally {
      queue.length = 0;
      running = false;
    }
  }

  function deliver(effect) {
    const name = effect.plugin;
    if (!Object.hasOwn(plugins, name)) {
      throw new Error("Unknown module: " + name);
    }
    plugins[name].handle(effect, dispatch);
  }

  for (const module of Object.values(plugins)) {
    module.init?.(dispatch);
  }
  dispatch(init);
  return { dispatch };
}
