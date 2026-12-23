import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { createTimePlugin } from "@pavlus/client/plugins/time";
import { Inventory } from "./app.ts";
import { initial, type State } from "./model.ts";
import "./style.css";

const bench =
  import.meta.env.MODE === "bench"
    ? await import("../bench/instrument.ts")
    : undefined;
const devtools =
  import.meta.env.DEV &&
  (location.pathname === "/debug.html" ||
    new URLSearchParams(location.search).has("debug"))
    ? await import("../../../framework/debug-panel/agent/pavlus-debug-agent.ts")
    : undefined;
const inventory = new Inventory();
const debug = devtools?.createPavlusDebug({
  app: inventory,
  name: "Stockroom",
  onRestore: "paint",
});
const state = createStorePlugin(initial(), { maxHistory: debug ? 50 : 0 });
const plugins = {
  store: state,
  dom: new DomPlugin(),
  http: createHttpPlugin({ traceFetch: debug?.traceFetch }),
  time: createTimePlugin(),
  ...(debug && { debug: debug.plugin }),
};
debug?.watch(plugins);
const app = createApp<State>({
  app: inventory,
  mount: "#app",
  plugins,
  onStep: debug?.onStep ?? bench?.observe,
});
bench?.instrument(app, state);
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());
