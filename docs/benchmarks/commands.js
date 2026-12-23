// The immutable adapters build their next array inside the timed interval.
export function move(rows, from, to) {
  const next = rows.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function commands(mode, replace) {
  if (mode === "snapshot") return replace;
  let rows = [];
  return (action) => {
    switch (action.type) {
      case "insert":
        rows = action.rows;
        break;
      case "edit":
        rows = rows.with(action.index, {
          ...rows[action.index],
          name: action.name,
        });
        break;
      case "move":
        rows = move(rows, action.from, action.to);
        break;
      case "clear":
        rows = [];
        break;
      default:
        throw Error("Unknown list command");
    }
    return replace(rows);
  };
}
