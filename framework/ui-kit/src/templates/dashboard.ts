import type { Labels } from "../labels.ts";
import { type Message, namespace } from "@pavlus/client";
import view from "./dashboard.pavlus";
import "./dashboard.css";
import people from "../elements/avatars.ts";
import activity from "../blocks/activity.ts";
import tasks from "../blocks/tasks.ts";
const initial = {
  people: people.initial,
  activity: activity.initial,
  tasks: tasks.initial,
};
const children = [
  namespace("people", people, { key: "people" }),
  namespace("activity", activity, { key: "activity" }),
  namespace("tasks", tasks, { key: "tasks" }),
];
function dispatch(message: Message, state: typeof initial) {
  return children.flatMap((child) => child(message, state));
}

function present(state: typeof initial, labels: Labels) {
  return {
    ...state,
    text: labels.dashboard,
    peopleText: labels.avatars,
    activity: activity.present(state.activity, labels),
    tasks: tasks.present(state.tasks, labels),
  };
}
export default { view, initial, dispatch, present };
