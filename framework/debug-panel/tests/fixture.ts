import { Component, createApp } from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { createPavlusDebug } from "../agent/pavlus-debug-agent.ts";

class Counter extends Component<{ count: number }> {
  increment(_m: unknown, s: { count: number }) {
    return [store.set("count", s.count + 1, { onSuccess: "paint" })];
  }
  paint() {
    return [];
  }
}
class Example extends Component {
  children = {
    counter: { component: new Counter(), key: "counter", tag: "Counter" },
  };
}
const root = new Example();
const state = createStorePlugin({
  counter: { count: 0 },
  token: "hidden-test-token",
});
const debug = createPavlusDebug({ app: root, name: "Live counter" });
const plugins = { store: state, debug: debug.plugin };
debug.watch(plugins);
const app = createApp({ app: root, plugins, onStep: debug.onStep });
document.querySelector("button")!.onclick = () =>
  app.dispatch({ id: "counter.increment" });
Object.assign(window, { readCount: () => state.getState().counter.count });
