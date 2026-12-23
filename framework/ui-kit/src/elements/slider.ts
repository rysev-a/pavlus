import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./slider.pavlus";
import "./slider.css";

const initial = { percent: 64 };
function dispatch({ id, event }: Message) {
  return id === "slide" ? [store.set("percent", Number(event?.value))] : [];
}

export default { view, initial, dispatch };
