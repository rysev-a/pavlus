import { compileApp, createApp } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./dashboard.pavlus";

export function mount(root, mode, initial) {
  const plan = compileApp({
    initial,
    view,
    handlers: {
      snapshot: ({ payload }) => [store.set(payload)],
      metric: ({ payload }) => [store.set("online", payload.online)],
      tick: ({ payload }) => [
        store.set("requests", payload.requests),
        store.set(["bars", payload.index, "height"], payload.height),
      ],
      alert: ({ payload }) => [
        store.set("errors", payload.errors),
        store.set("alert", payload.alert),
      ],
      refresh: ({ payload }) => [store.set(payload.next)],
    },
    render: ["snapshot", "metric", "tick", "alert", "refresh"],
  });
  const app = createApp({ ...plan, mount: root });
  return (payload) =>
    app.dispatch({
      id: mode === "snapshot" ? "snapshot" : payload.type,
      payload,
    });
}
