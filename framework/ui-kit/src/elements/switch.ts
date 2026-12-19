import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./switch.pavlus";
import "./switch.css";

const initial = { enabled: true, checked: "true" };
function dispatch({ id }: Message, state: typeof initial) {
  return id === "toggle"
    ? [
        store.merge({
          enabled: !state.enabled,
          checked: String(!state.enabled),
        }),
      ]
    : [];
}

export default { view, initial, dispatch };
