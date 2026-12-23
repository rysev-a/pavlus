import { createApp, withListDrag, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
  type StorePaint,
} from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

const ru = document.documentElement.lang === "ru";
const initial = [
  { id: 1, name: ru ? "Ада" : "Ada" },
  { id: 2, name: ru ? "Бен" : "Ben" },
  { id: 3, name: ru ? "Клео" : "Cleo" },
];
const labels = ru
  ? { up: "Выше", down: "Ниже", reset: "Сбросить" }
  : { up: "Move up", down: "Move down", reset: "Reset" };
type State = { rows: typeof initial; labels: typeof labels };
const paint = { onSuccess: "paint" };

function dispatch({ id, payload }: Message) {
  if (id === "reset") return [store.set("rows", initial, paint)];
  if (id !== "paint") return [];
  const { prev, next, changes } = payload as StorePaint<State>;
  return [DomPlugin.update(view.diff(prev, next, changes))];
}

const list = { view, dispatch };

createApp<State>({
  mount: "#app",
  app: withListDrag(list, "rows"),
  plugins: {
    dom: new DomPlugin(),
    store: createStorePlugin({ rows: initial, labels }),
  },
});
