import { move } from "./commands.js";
import { For } from "solid-js";
import { render } from "solid-js/web";
import { createStore, reconcile, unwrap } from "solid-js/store";

export function mount(root, mode) {
  const [rows, setRows] = createStore([]);
  render(
    () => (
      <ul>
        <For each={rows}>{(row) => <li>{row.name}</li>}</For>
      </ul>
    ),
    root,
  );
  if (mode === "targeted")
    return (action) => {
      switch (action.type) {
        case "insert":
          return setRows(reconcile(action.rows, { key: "id" }));
        case "edit":
          return setRows(action.index, "name", action.name);
        case "move":
          return setRows(
            reconcile(move(unwrap(rows), action.from, action.to), {
              key: "id",
            }),
          );
        case "clear":
          return setRows(reconcile([]));
      }
    };
  return (next) => setRows(reconcile(next, { key: "id" }));
}
