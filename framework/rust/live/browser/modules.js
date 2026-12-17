// Names are local to the parent. A ticket identifies one load, even if a
// parent removes and requests the same child again in the same visit.
export default function modules() {
  const pending = new Map(),
    active = new Map();
  let ctx;

  function close(path) {
    const within = (key) => key === path || key.startsWith(path + ".");
    for (const key of pending.keys()) if (within(key)) pending.delete(key);
    for (const [key, scope] of [...active].reverse()) {
      if (!within(key)) continue;
      active.delete(key);
      delete scope.parent[scope.name];
      scope.controller.abort();
      for (const remove of scope.removers.reverse()) remove();
    }
  }

  // Only compiled code is shared. Each child owns its own Wasm instance
  // and its own previous tree, independent of the enclosing page.
  function renderer(file, signal) {
    const view = ctx.modules.get(file);
    const dom = ctx.modules.get("dom.js")();
    let target, previous;
    return (root, next) => {
      if (signal.aborted) return;
      if (!target) {
        target = root;
        dom.init({ root });
      }
      if (root !== target) throw Error("Child view already mounted");
      dom.handle({ plugin: "dom", type: "render", view, previous: previous ?? next, next });
      previous = next;
    };
  }

  function mount(request, child) {
    const { path, prefix, name } = request;
    const parent = prefix ? active.get(prefix).children : ctx.children;
    const handler = ctx.modules.get(child.app);
    if (typeof handler !== "function") throw Error("Missing child " + path);
    const children = Object.create(null);
    const controller = new AbortController();
    const { signal } = controller;
    const render = child.view ? renderer(child.view, signal) : undefined;
    const plugins = new Map(),
      removers = [];
    active.set(path, { parent, name, children, controller, plugins, removers });

    // A child's local messages travel up through its parent. Forwarded
    // effects can target its private plugins or a shared document plugin.
    parent[name] = (message, state) => {
      if (signal.aborted) return [];
      return handler(message, state, children).map((effect) => {
        if (effect.plugin === "modules" && !effect.prefix) return { ...effect, prefix: path };
        if (plugins.has(effect.plugin)) return { ...effect, plugin: path + ":" + effect.plugin };
        return effect;
      });
    };
    for (const file of child.plugins) {
      const plugin = ctx.modules.get(file)();
      plugins.set(plugin.name, plugin);
      removers.push(
        ctx.use({
          name: path + ":" + plugin.name,
          init() {
            plugin.init?.({
              root: ctx.root,
              signal,
              render,
              send: (msg) => !signal.aborted && ctx.send(msg),
              dispatch: (msg, context) => {
                if (!signal.aborted) ctx.dispatch({ ...msg, id: path + "." + msg.id }, context);
              },
            });
          },
          handle: (effect, context) => plugin.handle(effect, context),
          dispose: () => plugin.dispose?.(),
        }),
      );
    }
  }

  function reply(request, ok) {
    const id = ok ? request.onSuccess : request.onError;
    if (id) ctx.dispatch({ id: request.prefix ? request.prefix + "." + id : id });
  }

  function notify(hook, args) {
    for (const scope of active.values())
      for (const plugin of scope.plugins.values()) plugin[hook]?.(...args);
  }

  return {
    name: "modules",
    init(context) {
      ctx = context;
    },
    handle(effect) {
      const { name, prefix } = effect;
      const path = prefix ? prefix + "." + name : name;
      if (effect.type === "unload") return close(path);
      if (effect.type !== "load" || pending.has(path)) return;
      if (active.has(path)) return reply(effect, true);
      const ticket = crypto.randomUUID();
      pending.set(path, { ...effect, path, ticket });
      ctx.send({ id: "module", name: path, ticket });
    },
    module({ ticket, child }) {
      const request = [...pending.values()].find((r) => r.ticket === ticket);
      if (!request || ctx.signal.aborted) return;
      pending.delete(request.path);
      if (!child) return reply(request, false);
      try {
        mount(request, child);
      } catch (error) {
        close(request.path);
        console.error(error);
        return reply(request, false);
      }
      reply(request, true);
    },
    before(...args) {
      notify("before", args);
    },
    paint(...args) {
      notify("paint", args);
    },
    dispose() {
      pending.clear();
      for (const path of active.keys()) close(path);
    },
  };
}
