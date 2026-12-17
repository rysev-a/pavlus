import {
  Component,
  createApp,
  type Message,
  type Effect,
  type Plugin,
} from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { createPavlusDebug } from "../../../framework/debug-panel/agent/pavlus-debug-agent.ts";

type State = { counter: { count: number } };

class Counter extends Component<State["counter"]> {
  increment(_message: Message, state: State["counter"]) {
    return [store.set("count", state.count + 1)];
  }
}
class Example extends Component<State> {
  children = {
    counter: { component: new Counter(), key: "counter", tag: "Counter" },
  };
}

// Only the sample counter opts into inspection, on the user's first click.
function connect(output: HTMLOutputElement) {
  const display: Plugin<Effect, State> = {
    name: "counterDisplay",
    handle() {},
    onState(state) {
      output.value = String(state.counter.count);
    },
  };
  const root = new Example();
  const debug = createPavlusDebug({ app: root, name: "Pavlus site counter" });
  const plugins = [
    createStorePlugin({ counter: { count: 0 } }),
    display,
    debug.plugin,
  ];
  debug.watch(plugins);
  return createApp({ app: root, plugins, onStep: debug.onStep });
}
const output = document.querySelector<HTMLOutputElement>("#count")!;
let app: ReturnType<typeof connect> | undefined;
document.querySelector("#increment")!.addEventListener("click", () => {
  app ??= connect(output);
  app.dispatch({ id: "counter.increment" });
});
