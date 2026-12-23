import { compileApp, createApp } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

const ru = document.documentElement.lang === "ru";
const initial = [
  { id: 1, name: ru ? "Ада" : "Ada" },
  { id: 2, name: ru ? "Бен" : "Ben" },
  { id: 3, name: ru ? "Клео" : "Cleo" },
];

const list = compileApp({
  initial: { rows: initial },
  view,
  handlers: {
    add(_, { rows }) {
      const key = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
      const row = { id: key, name: (ru ? "Участник " : "User ") + key };
      return [store.insert("rows", rows.length, row)];
    },
    edit: (_, { rows }) => [store.set("rows.0.name", rows[0].name + "!")],
    move: (_, { rows }) => [store.move("rows", rows.length - 1, 0)],
    remove: () => [store.remove("rows.0")],
    reset: () => [store.set("rows", initial)],
  },
  render: ["add", "edit", "move", "remove", "reset"],
});
createApp({ ...list, mount: "#app" });
