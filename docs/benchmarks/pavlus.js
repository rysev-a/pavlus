import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

export function mount(root, mode) {
  const app = createApp({
    mount: root,
    plugins: { dom: new DomPlugin(), store: createStorePlugin({ rows: [] }) },
    app: {
      view,
      dispatch({ id, payload }) {
        if (id === "edit")
          return [
            store.set(["rows", payload.index, "name"], payload.name, {
              onSuccess: "paint",
            }),
          ];
        if (id === "move")
          return [
            store.move("rows", payload.from, payload.to, {
              onSuccess: "paint",
            }),
          ];
        if (id === "replace")
          return [store.set("rows", payload, { onSuccess: "paint" })];
        if (id === "paint")
          return [
            DomPlugin.update(
              view.diff(
                payload.prev,
                payload.next,
                mode === "targeted" ? payload.changes : undefined,
              ),
            ),
          ];
        return [];
      },
    },
  });
  if (mode === "targeted")
    return (action) => {
      if (action.type === "insert" || action.type === "clear")
        return app.dispatch({ id: "replace", payload: action.rows ?? [] });
      return app.dispatch({ id: action.type, payload: action });
    };
  return (rows) => app.dispatch({ id: "replace", payload: rows });
}
