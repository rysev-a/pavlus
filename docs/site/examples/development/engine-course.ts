// Each checkpoint is a complete, standalone engine.mjs. Share the parts that
// stay the same so a reader can follow one file from the first line onward.
const file = (...blocks: string[]) => blocks.join("\n\n");
const up = 'const click = { id: "increment" };';
const invoke = 'engine.dispatch({ id: "increment" });';
const decision = `function counter(message, count) {
  if (message.id !== "increment") return [];
  return [{ plugin: "store", type: "set", value: count + 1 }];
}`;
const assertions = `const expected = [{ plugin: "store", type: "set", value: 5 }];
if (JSON.stringify(counter(click, 4)) !== JSON.stringify(expected)) {
  throw new Error("Expected a write of 5");
}
if (counter({ id: "reset" }, 4).length !== 0) {
  throw new Error("Unknown messages should do nothing");
}
console.log("2 checks passed");`;
const policy = `function counter(message, count) {
  if (message.id !== "increment") return [];
  const next = count + 1;
  return [
    { plugin: "store", type: "set", value: next },
    { plugin: "screen", type: "show", value: next },
  ];
}`;
const store = `let count = 4;
const store = {
  getState: () => count,
  handle(effect) {
    count = effect.value;
  },
};`;
const screen = `const screen = {
  handle(effect) {
    console.log("screen", effect.value);
  },
};`;
const manual = `const effects = counter(click, store.getState());
store.handle(effects[0]);`;
const lookup = `const plugins = { store, screen };`;
const direct = `function dispatch(message) {
  const effects = counter(message, store.getState());
  for (const effect of effects) {
    const plugin = plugins[effect.plugin];
    plugin.handle(effect);
  }
}`;
const shell = (...methods: string[]) =>
  `class Engine {\n${file(...methods)}\n}`;
const simple = shell(
  `  constructor(app, plugins) {
    this.app = app;
    this.plugins = plugins;
  }`,
  `  dispatch = (message) => {
    const state = this.plugins.store.getState();
    const effects = this.app(message, state);
    for (const effect of effects) {
      const plugin = this.plugins[effect.plugin];
      plugin.handle(effect, this.dispatch);
    }
  };`,
);
const twice = `${invoke}\n${invoke}`;
const install = `  constructor(app, plugins) {
    this.app = app;
    this.plugins = Object.assign(Object.create(null), plugins);
  }`;
const process = `  process(message) {
    const state = this.plugins.store.getState();
    for (const effect of this.app(message, state)) {
      const plugin = this.plugins[effect.plugin];
      if (!plugin) throw new Error("Missing plugin " + effect.plugin);
      plugin.handle(effect, this.dispatch);
    }
  }`;
const dispatch = `  dispatch = (message) => {
    this.process(message);
  };`;
const engine = "const engine = new Engine(counter, { store, screen });";
const confirm = store
  .replace("handle(effect)", "handle(effect, reply)")
  .replace(
    "count = effect.value;",
    `count = effect.value;
    if (effect.onSuccess) reply({ id: effect.onSuccess });`,
  );
const twoWrites = `function counter(message, count) {
  if (message.id === "read") {
    return [{ plugin: "screen", type: "show", value: count }];
  }
  if (message.id !== "increment") return [];
  return [
    { plugin: "store", type: "set", value: count + 1, onSuccess: "read" },
    { plugin: "store", type: "set", value: count + 2 },
  ];
}`;
const readBack = `${invoke}
console.log("store", store.getState());`;
const queue = `  queue = [];
  running = false;

  dispatch = (message) => {
    this.queue.push(message);
    if (this.running) return;
    this.running = true;
    try {
      for (const item of this.queue) this.process(item);
    } finally {
      this.queue.length = 0;
      this.running = false;
    }
  };`;
const start = `  start() {
    this.running = true;
    try {
      for (const plugin of Object.values(this.plugins)) {
        plugin.init?.(this.dispatch);
      }
    } finally {
      this.running = false;
    }
    this.dispatch({ id: "ready" });
  }`;
const source = `const source = {
  init(dispatch) {
    console.log("source starts");
    dispatch({ id: "increment" });
  },
};`;
const initialized = screen.replace(
  "  handle",
  `  init() {
    console.log("screen starts");
  },
  handle`,
);
const boot = `const engine = new Engine(counter, { store, source, screen });
engine.start();`;
const cards = `function cards(message) {
  if (message.id === "open") {
    return [{ plugin: "loader", type: "read", card: message.card }];
  }
  if (message.id === "loaded") {
    return [{ plugin: "screen", type: "show", value: message.card }];
  }
  return [];
}`;
const loader = `const pending = [];
const loader = {
  handle(effect, reply) {
    pending.push(() => reply({ id: "loaded", card: effect.card }));
  },
};`;
const requests = `engine.dispatch({ id: "open", card: 7 });
engine.dispatch({ id: "open", card: 8 });`;
const finish = `for (const finish of pending) finish();`;
const stateOptional = process.replace(
  ".store.getState()",
  ".store?.getState()",
);
const use = `  use(name, plugin) {
    if (Object.hasOwn(this.plugins, name)) {
      throw new Error("Duplicate plugin " + name);
    }
    this.plugins[name] = plugin;
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      delete this.plugins[name];
      plugin.dispose?.();
    };
  }`;
const cancellable = `const pending = [];
function createLoader() {
  const controller = new AbortController();
  return {
    handle(effect, dispatch) {
      const signal = controller.signal;
      pending.push(() => {
        if (signal.aborted) return;
        dispatch({ id: "loaded", card: effect.card });
      });
    },
    dispose() {
      controller.abort();
    },
  };
}`;
const addLoader = `const engine = new Engine(cards, { screen });
engine.start();
const remove = engine.use("loader", createLoader());`;
const scopes = `  scopes = new Map();

  signalFor(name) {
    if (!this.scopes.has(name)) {
      this.scopes.set(name, new AbortController());
    }
    return this.scopes.get(name).signal;
  }

  releaseScope(name) {
    this.scopes.get(name)?.abort();
    this.scopes.delete(name);
  }`;
const scoped = cards.replace(
  '    return [{ plugin: "loader", type: "read", card: message.card }];',
  `    return [{
      plugin: "loader", type: "read", card: message.card,
      scope: "cards." + message.card,
    }];`,
);
const combined = cancellable.replace(
  "const signal = controller.signal;",
  "const signal = AbortSignal.any([controller.signal, effect.signal]);",
);
const scopedProcess = stateOptional.replace(
  "plugin.handle(effect, this.dispatch);",
  `if (effect.scope) effect.signal = this.signalFor(effect.scope);
      plugin.handle(effect, this.dispatch);`,
);
const finalEngine = shell(install, scopedProcess, queue, start, use, scopes);
const finalApp = file(
  finalEngine,
  scoped,
  screen,
  combined,
  addLoader,
  requests,
);

export const programs = [
  "let count = 4;\ncount = count + 1;\nconsole.log(count);",
  `let count = 4;\n${up}\nif (click.id === "increment") count = count + 1;\nconsole.log(count);`,
  file(
    decision,
    up,
    "const count = 4;",
    "console.log(JSON.stringify(counter(click, count)));\nconsole.log(count);",
  ),
  file(decision, up, assertions),
  file(decision, store, up, manual, "console.log(store.getState());"),
  file(policy, store, screen, up, manual, "screen.handle(effects[1]);"),
  file(
    policy,
    store,
    screen,
    lookup,
    direct,
    'dispatch({ id: "increment" });\ndispatch({ id: "increment" });',
  ),
  file(
    simple,
    policy,
    store,
    screen,
    "const engine = new Engine(counter, { store, screen });",
    twice,
  ),
  file(shell(install, process, dispatch), policy, store, screen, engine, twice),
  file(
    shell(install, process, dispatch),
    twoWrites,
    confirm,
    screen,
    engine,
    readBack,
  ),
  file(
    shell(install, process, queue),
    twoWrites,
    confirm,
    screen,
    engine,
    readBack,
  ),
  file(
    shell(install, process, queue, start),
    policy,
    store,
    source,
    initialized,
    boot,
  ),
  file(
    shell(install, stateOptional, queue, start),
    cards,
    screen,
    loader,
    "const engine = new Engine(cards, { screen, loader });\nengine.start();",
    requests,
    finish,
  ),
  file(
    shell(install, stateOptional, queue, start, use),
    cards,
    screen,
    cancellable,
    addLoader,
    requests,
    'remove();\nengine.use("loader", createLoader());\nengine.dispatch({ id: "open", card: 9 });',
    finish,
  ),
  file(finalApp, 'engine.releaseScope("cards.7");', finish),
  file(
    finalApp,
    'engine.releaseScope("cards.7");\nengine.dispatch({ id: "open", card: 7 });',
    finish,
    "remove();",
  ),
];
