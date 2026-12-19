import type { Labels } from "../labels.ts";
import { type Message, namespace } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./feedback.pavlus";
import "./feedback.css";
import rating from "../elements/rating.ts";
const initial = { rating: rating.initial, comment: "", sent: false };
const stars = namespace("rating", rating, { key: "rating" });
function dispatch(message: Message, state: typeof initial) {
  if (message.id === "edit")
    return [store.set("comment", message.event?.value)];
  if (message.id === "submit" || message.id === "again")
    return [store.set("sent", message.id === "submit")];
  return stars(message, state);
}

function present(state: typeof initial, labels: Labels) {
  const text = labels.feedback;
  return {
    ...state,
    text,
    rating: rating.present(state.rating, labels),
    summary: text.score.replace("{score}", String(state.rating.score)),
  };
}
export default { view, initial, dispatch, present };
