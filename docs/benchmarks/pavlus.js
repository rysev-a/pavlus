import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

export function mount(root) {
  const app = createApp({
    mount: root,
    plugins: [new DomPlugin(), createStorePlugin({ rows: [] })],
    app: {
      view,
      dispatch({ id, payload }) {
        if (id === "replace")
          return [store.set("rows", payload, { onSuccess: "paint" })];
        if (id === "paint")
          return [DomPlugin.update(view.diff(payload.prev, payload.next))];
        return [];
      },
    },
  });
  return (rows) => app.dispatch({ id: "replace", payload: rows });
}
