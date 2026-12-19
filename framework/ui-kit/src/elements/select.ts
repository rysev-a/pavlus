import type { Labels } from "../labels.ts";
import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./select.pavlus";
import "./select.css";

const initial = {
  choices: [0, 1, 2].map((id) => ({
    id,
    active: id === 0,
  })),
};
function dispatch({ id, event }: Message, state: typeof initial) {
  if (id !== "choose") return [];
  const selected = Number(event?.value);
  return [
    store.set(
      "choices",
      state.choices.map((c) => ({ ...c, active: c.id === selected })),
    ),
  ];
}

function present(state: typeof initial, { select }: Labels) {
  return {
    label: select.label,
    choices: state.choices.map((c) => ({ ...c, title: select.roles[c.id] })),
  };
}
export default { view, initial, dispatch, present };
