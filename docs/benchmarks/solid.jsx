import { For } from "solid-js";
import { render } from "solid-js/web";
import { createStore, reconcile } from "solid-js/store";

export function mount(root) {
  const [rows, setRows] = createStore([]);
  render(
    () => (
      <ul>
        <For each={rows}>{(row) => <li>{row.name}</li>}</For>
      </ul>
    ),
    root,
  );
  return (next) => setRows(reconcile(next, { key: "id" }));
}
