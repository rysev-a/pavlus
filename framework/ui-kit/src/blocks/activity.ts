import type { Labels } from "../labels.ts";
import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./activity.pavlus";
import "./activity.css";

const weeks = [113, 162, 130, 192, 158, 215, 278];
const months = [
  64,
  82,
  67,
  48,
  122,
  141,
  118,
  144,
  120,
  168,
  158,
  105,
  125,
  148,
  177,
  150,
  132,
  188,
  144,
  157,
  202,
  210,
  177,
  ...weeks,
];
function series(week: boolean) {
  const values = week ? weeks : months;
  const total = values.reduce((sum, n) => sum + n, 0);
  const line = values
    .map(
      (n, i) =>
        (i ? "L" : "M") +
        (2 + (336 * i) / (values.length - 1)) +
        " " +
        (110 - n / 3),
    )
    .join(" ");
  return {
    week: String(week),
    month: String(!week),
    total,
    change: week ? "+12%" : "+28%",
    line,
  };
}
const initial = series(true);
function dispatch({ id }: Message) {
  return id === "week" || id === "month"
    ? [store.merge(series(id === "week"))]
    : [];
}

function present(state: typeof initial, { activity: text }: Labels) {
  const week = state.week === "true";
  return {
    ...state,
    text,
    chart: week ? text.weekChart : text.monthChart,
    start: week ? text.weekStart : text.monthStart,
    total: state.total.toLocaleString(text.locale),
  };
}
export default { view, initial, dispatch, present };
