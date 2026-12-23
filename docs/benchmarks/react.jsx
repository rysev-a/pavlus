import { commands } from "./commands.js";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

function Rows({ rows }) {
  return rows.map((row) => <li key={row.id}>{row.name}</li>);
}

export function mount(root, mode) {
  const app = createRoot(root);
  // Mount the batch with one placement. Keep the same ul and keyed rows
  // through edits and reorders so React can preserve each DOM node.
  return commands(mode, (rows) =>
    flushSync(() =>
      app.render(<ul>{rows.length > 0 && <Rows rows={rows} />}</ul>),
    ),
  );
}
