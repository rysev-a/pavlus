import { createApp, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import view from "./counter.pavlus";

type State = { pages: number };

function dispatch({ id, payload }: Message, state: State) {
  if (id === "read")
    return [store.set("pages", state.pages + 1, { onSuccess: "paint" })];
  if (id === "paint") {
    const { prev, next } = payload as { prev: State; next: State };
    return [DomPlugin.update(view.diff(prev, next))];
  }
  return [];
}

const counter = { view, dispatch };

createApp<State>({
  mount: "#app",
  app: counter,
  plugins: { dom: new DomPlugin(), store: createStorePlugin({ pages: 0 }) },
});
