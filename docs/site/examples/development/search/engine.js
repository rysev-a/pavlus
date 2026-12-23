export const run = (app, { dom, store, http, timer }) => {
  const queue = [];
  let running = false;

  const next = message => {
    queue.push(message);
    if (running) return;

    running = true;
    try {
      while (queue.length) {
        const effects = app(queue.shift(), store);
        effects.forEach(({ type, payload }) => {
          if (type === "dom") dom.handle(payload);
          if (type === "store") store.handle(payload);
          if (type === "http") http.handle(payload);
          if (type === "timer") timer.handle(payload);
        });
      }
    } finally {
      running = false;
      queue.length = 0;
    }
  };

  dom.subscribe(next);
  store.subscribe(next);
  http.subscribe(next);
  timer.subscribe(next);
  return next;
};
