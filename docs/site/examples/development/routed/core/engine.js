export const run = (app, { dom, store, http, router }) => {
  const next = message => {
    const effects = app(message, store);
    effects.forEach(({ type, payload }) => {
      if (type === "dom") dom.handle(payload);
      if (type === "store") store.handle(payload);
      if (type === "http") http.handle(payload);
      if (type === "router") router.handle(payload);
    });
  };

  dom.subscribe(next);
  store.subscribe(next);
  http.subscribe(next);
  router.subscribe(next);

  return next;
};
