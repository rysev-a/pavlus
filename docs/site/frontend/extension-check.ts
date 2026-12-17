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

// The link also works as a bookmark and falls back to the installation card
// if the page is opened with scripts disabled.
const guide = document.querySelector<HTMLDialogElement>("#chrome-guide")!;
const link = document.querySelector<HTMLAnchorElement>("#chrome-link")!;
const copy = document.querySelector<HTMLButtonElement>("#copy-address")!;
function showGuide() {
  copy.textContent = "Copy";
  guide.showModal();
}
link.addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showGuide();
});
function followSetupLink() {
  if (location.hash === link.hash) showGuide();
  else if (guide.open) guide.close();
}
window.addEventListener("hashchange", followSetupLink);
followSetupLink();
copy.addEventListener("click", async () => {
  const address = guide.querySelector(".chrome-address code")!;
  try {
    await navigator.clipboard.writeText(address.textContent!);
    copy.textContent = "Copied";
  } catch {
    window.getSelection()?.selectAllChildren(address);
    copy.textContent = "Copy manually";
  }
});
