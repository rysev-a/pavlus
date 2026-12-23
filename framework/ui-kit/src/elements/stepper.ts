import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./stepper.pavlus";
import "./stepper.css";

const initial = { count: 3, atMin: false, atMax: false };
function dispatch({ id }: Message, state: typeof initial) {
  if (id !== "decrease" && id !== "increase") return [];
  const count = Math.max(
    0,
    Math.min(10, state.count + (id === "increase" ? 1 : -1)),
  );
  return [store.merge({ count, atMin: count === 0, atMax: count === 10 })];
}

export default { view, initial, dispatch };
