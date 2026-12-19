import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

export function mount(root) {
  const app = createRoot(root);
  return (rows) =>
    flushSync(() =>
      app.render(
        <ul>
          {rows.map((row) => (
            <li key={row.id}>{row.name}</li>
          ))}
        </ul>,
      ),
    );
}
