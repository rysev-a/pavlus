import { createApp, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createHttpPlugin,
  httpEffector as http,
} from "@pavlus/client/plugins/http";
import {
  createStorePlugin,
  storeEffector as store,
  type StorePaint,
} from "@pavlus/client/plugins/store";
import view from "./hello.pavlus";

type State = { message: string };

function dispatch({ id, payload }: Message) {
  switch (id) {
    case "hello":
      return [
        http.request({
          id: "greeting",
          url: "/api/hello",
          onSuccess: "received",
          onError: "failed",
        }),
      ];
    case "received": {
      const { data } = payload as { data: State };
      return [store.set("message", data.message, { onSuccess: "paint" })];
    }
    case "failed":
      return [store.set("message", "Try again.", { onSuccess: "paint" })];
    case "paint": {
      const { prev, next } = payload as StorePaint<State>;
      return [DomPlugin.update(view.diff(prev, next))];
    }
    default:
      return [];
  }
}

const greeting = { view, dispatch };

createApp<State>({
  mount: "#app",
  app: greeting,
  plugins: {
    dom: new DomPlugin(),
    store: createStorePlugin({ message: "Ready" }),
    http: createHttpPlugin(),
  },
});
