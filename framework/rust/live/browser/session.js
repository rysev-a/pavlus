export default function session({ root, state, modules, send }) {
  const installed = [];
  const store = modules.get("store.js")(state);
  const { getState } = store;
  let app,
    view,
    children,
    connected = false,
    nav = 0;

  const createApp = modules.get("core.js");
  const { dispatch, use } = createApp((message) => {
    const { id, reset, changes, previous, next } = message;
    if (id === "live.frame") return [{ plugin: "store", type: "apply", reset, changes }];
    if (id === "store.updated") return [{ plugin: "dom", type: "render", view, previous, next }];
    return connected ? app(message, getState(), children) : [];
  });

  function notify(hook, ...args) {
    for (const { plugin } of installed) plugin[hook]?.(...args);
  }

  function leave() {
    connected = false;
    notify("disconnect");
    while (installed.at(-1)?.local) {
      const { remove, controller } = installed.pop();
      controller.abort();
      remove();
    }
  }

  function install(file, local) {
    const plugin = file === "store.js" ? store : modules.get(file)();
    const controller = new AbortController();
    const { signal } = controller;
    const remove = use(plugin, {
      root,
      modules,
      use,
      children,
      getState,
      signal,
      send(msg) {
        if (signal.aborted) return;
        if (msg.id === "navigate") {
          leave();
          ++nav;
        }
        send({ ...msg, nav });
      },
      beforeRender: (prev, next) => notify("before", prev, next),
    });
    installed.push({ plugin, controller, remove, local });
  }

  return {
    receive(frame) {
      if (frame.nav !== nav) return;
      if (frame.ticket) return notify("module", frame);
      if (frame.screen) {
        if (connected) leave();
        const screen = frame.screen;
        app = modules.get(screen.app);
        view = modules.get(screen.view);
        children = Object.create(null);
        if (!installed.length) for (const file of screen.plugins) install(file, false);
        for (const file of screen.local) install(file, true);
      }
      const previous = getState();
      dispatch({ ...frame, id: "live.frame" });
      connected = true;
      notify("paint", previous, getState(), frame);
      dispatch({ id: "paint", previous });
    },
    disconnect() {
      leave();
      nav = 0;
    },
  };
}
