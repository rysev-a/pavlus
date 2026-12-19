import type { Labels } from "../labels.ts";
import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./rating.pavlus";
import "./rating.css";

function rating(score: number) {
  return {
    score,
    stars: [1, 2, 3, 4, 5].map((n) => ({
      n,
      chosen: String(score === n),
      filled: n <= score,
    })),
  };
}
const initial = rating(4);
function dispatch({ id, payload }: Message) {
  return id === "rate" ? [store.merge(rating(Number(payload)))] : [];
}

function present(state: typeof initial, { rating: text }: Labels) {
  return {
    ...state,
    text,
    stars: state.stars.map((star) => ({
      ...star,
      label: star.n + " " + text.outOf,
    })),
  };
}
export default { view, initial, dispatch, present };
