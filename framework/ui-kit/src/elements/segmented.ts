import type { Labels } from "../labels.ts";
import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./segmented.pavlus";
import "./segmented.css";

const initial = {
  choices: [
    {
      id: 0,
      icon: "M3 3h5v5H3z M12 3h5v5h-5z M3 12h5v5H3z M12 12h5v5h-5z",
      active: "true",
    },
    {
      id: 1,
      icon: "M7 5h10M7 10h10M7 15h10M3 5h.3M3 10h.3M3 15h.3",
      active: "false",
    },
    { id: 2, icon: "M3 3h5v14H3z M12 3h5v9h-5z", active: "false" },
  ],
};
function dispatch({ id, payload }: Message, state: typeof initial) {
  return id === "choose"
    ? [
        store.set(
          "choices",
          state.choices.map((item) => ({
            ...item,
            active: String(item.id === payload),
          })),
        ),
      ]
    : [];
}

function present(state: typeof initial, { segmented: text }: Labels) {
  return {
    ...state,
    text,
    choices: state.choices.map((item) => ({
      ...item,
      name: text.options[item.id],
    })),
  };
}
export default { view, initial, dispatch, present };
