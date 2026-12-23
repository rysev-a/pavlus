import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./checkbox.pavlus";
import "./checkbox.css";

const initial = { done: true };
function dispatch({ id }: Message, state: typeof initial) {
  return id === "toggle" ? [store.set("done", !state.done)] : [];
}

export default { view, initial, dispatch };
