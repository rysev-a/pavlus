const { screen, state, children } = JSON.parse(initial.textContent);

function send({ id, name, ticket, nav }) {
  if (id !== "module") throw Error("Unknown static message: " + id);
  let parent = screen.app,
    child;
  for (const key of name.split(".")) {
    const edges = children[parent];
    if (!edges || !Object.hasOwn(edges, key)) return client.receive({ ticket, nav });
    child = edges[key];
    parent = child.app;
  }
  deliverChild({ ticket, nav, child }, client.receive);
}

try {
  await loadScreen(screen);
  client = cache.get("session.js")({
    root: document.getElementById("app"),
    state,
    modules: cache,
    send,
  });
  initial.remove();
  client.receive({ nav: 0, screen });
  page.dataset.status = "live";
} catch (error) {
  page.dataset.status = "error";
  document.getElementById("notice").textContent = "Could not load this view. Reload to retry.";
  console.error(error);
}
