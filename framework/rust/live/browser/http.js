const loading = new Map();

async function fetchFile(name) {
  if (!Object.hasOwn(pins, name)) throw Error("Unknown module: " + name);
  const url = new URL(pins[name] + "-" + name, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw Error("Cannot load " + name);
  cache.set(name, await decode(name, await response.arrayBuffer()));
}

function loadScreen(screen) {
  return load(screen, ["core.js", "session.js", ...screen.local]);
}

function load({ app, view, plugins }, extra = []) {
  const files = [app, view, ...plugins, ...extra];
  return Promise.all(
    files.map((name) => {
      if (!name || cache.has(name)) return;
      if (!loading.has(name))
        loading.set(
          name,
          fetchFile(name).finally(() => loading.delete(name)),
        );
      return loading.get(name);
    }),
  );
}

// A slow child must never hold up a navigation or another screen update.
function deliverChild({ nav, ticket, child }, reply) {
  load(child).then(
    () => reply({ nav, ticket, child }),
    () => reply({ nav, ticket }),
  );
}
