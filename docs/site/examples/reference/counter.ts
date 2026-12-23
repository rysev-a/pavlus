import { Component, createApp, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import view from "./counter.pavlus";

type State = { count: number };

class Counter extends Component<State> {
  view = view;

  inc(_message: Message, state: State) {
    return [store.set("count", state.count + 1, { onSuccess: "paint" })];
  }

  paint({ payload }: Message) {
    const { prev, next } = payload as { prev: State; next: State };
    return [DomPlugin.update(view.diff(prev, next))];
  }
}

export const counter = createApp<State>({
  mount: "#app",
  app: new Counter(),
  plugins: { store: createStorePlugin({ count: 0 }), dom: new DomPlugin() },
});
