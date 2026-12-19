import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./button.pavlus";
import "./button.css";

const initial = { following: false, followPressed: "false", favorite: "true" };
function dispatch({ id }: Message, state: typeof initial) {
  if (id === "follow")
    return [
      store.merge({
        following: !state.following,
        followPressed: String(!state.following),
      }),
    ];
  if (id === "favorite")
    return [store.set("favorite", String(state.favorite !== "true"))];
  return [];
}

export default { view, initial, dispatch };
