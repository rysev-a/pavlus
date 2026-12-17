function reduce(previous, { reset, changes }) {
  if (!changes) return previous;
  const next = Object.assign(reset ? {} : { ...previous }, changes.set);
  for (const key of changes.remove) delete next[key];
  for (const [field, start, count, items] of changes.splice) {
    const rows = next[field];
    next[field] = rows.slice(0, start).concat(items, rows.slice(start + count));
  }
  return next;
}

export default function store(state) {
  let ctx;
  return {
    name: "store",
    getState: () => state,
    init(context) {
      ctx = context;
    },
    handle(effect) {
      if (effect.type !== "apply") return;
      const previous = state;
      state = reduce(previous, effect);
      ctx.dispatch({ id: "store.updated", previous, next: state });
    },
  };
}
