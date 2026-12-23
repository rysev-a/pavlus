// A first sketch of the engine. Run with node framework/core/examples/00-engine.js
class Engine {
  constructor(app, plugins) {
    this.app = app;
    this.plugins = plugins;
  }

  dispatch = (message) => {
    const injected = { store: this.plugins.store.injectMessage() };
    const effects = this.app({ ...message, injected });
    for (const effect of effects) {
      const plugin = this.plugins[effect.plugin];
      plugin.handle(effect, this.dispatch);
    }
  };
}

// A pure decision. Calling counter alone never changes the count.
function counter(message) {
  const count = message.injected.store;
  if (message.id !== "increment") return [];
  return [{ plugin: "store", type: "set", value: count + 1 }];
}

let count = 4;
const store = {
  injectMessage: () => count,
  handle(effect) {
    count = effect.value;
  },
};

const engine = new Engine(counter, { store });
engine.dispatch({ id: "increment" });
console.log(count); // 5
