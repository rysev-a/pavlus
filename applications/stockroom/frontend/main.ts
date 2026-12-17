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
const state = createStorePlugin(initial(), { maxHistory: 0 });
const app = createApp<State>({
  app: new Inventory(),
  mount: "#app",
  plugins: [state, new DomPlugin(), createHttpPlugin(), createTimePlugin()],
  onStep: bench?.observe,
});
bench?.instrument(app, state);
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());
