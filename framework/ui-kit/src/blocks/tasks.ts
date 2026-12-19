import type { Labels } from "../labels.ts";
import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./tasks.pavlus";
import "./tasks.css";
import "../elements/checkbox.css";
import "../elements/progress.css";
const tasks = [0, 1, 2].map((id) => ({ id, done: id < 2 }));
function progress(tasks: { id: number; done: boolean }[]) {
  const done = tasks.filter((task) => task.done).length;
  return {
    tasks,
    done,
    total: tasks.length,
    percent: Math.round((100 * done) / tasks.length),
  };
}
const initial = progress(tasks);
function dispatch({ id }: Message, state: typeof initial) {
  const match = /^task\.(\d+)\.toggle$/.exec(id);
  if (!match) return [];
  const tasks = state.tasks.map((task) =>
    task.id === Number(match[1]) ? { ...task, done: !task.done } : task,
  );
  return [store.merge(progress(tasks))];
}

function present(state: typeof initial, { tasks: text }: Labels) {
  return {
    ...state,
    text,
    meter: { label: text.meter },
    summary: text.count
      .replace("{done}", String(state.done))
      .replace("{total}", String(state.total)),
    tasks: state.tasks.map((task) => ({ ...task, label: text.items[task.id] })),
  };
}
export default { view, initial, dispatch, present };
