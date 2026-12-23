import { compileApp, createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

export function mount(root, mode, size, writes) {
  const initial = {
    rows: Array.from({ length: size }, (_, id) => ({ id, name: "Row " + id })),
  };
  const mid = Math.floor(size / 2);
  const path = ["rows", mid, "name"];
  const options = mode === "reply" ? { onSuccess: "paint" } : undefined;
  const edit = ({ payload }) =>
    writes === 1
      ? [store.set(path, payload, options)]
      : [
          store.set(path, payload + "a", options),
          store.set(path, payload + "b", options),
          store.set(path, payload + "c", options),
          store.set(path, payload, options),
        ];
  const plan =
    mode === "reply"
      ? {
          plugins: { store: createStorePlugin(initial), dom: new DomPlugin() },
          app: {
            view,
            dispatch(message) {
              if (message.id === "edit") return edit(message);
              if (message.id !== "paint") return [];
              const { prev, next, changes } = message.payload;
              return [DomPlugin.update(view.diff(prev, next, changes))];
            },
          },
        }
      : compileApp({ initial, view, handlers: { edit }, render: ["edit"] });
  return createApp({ ...plan, mount: root });
}
