import { commands } from "./commands.js";
import { createApp, h, nextTick, shallowRef } from "vue";

export function mount(root, mode) {
  const rows = shallowRef([]);
  createApp({
    render: () =>
      h(
        "ul",
        rows.value.map((row) => h("li", { key: row.id }, row.name)),
      ),
  }).mount(root);
  return commands(mode, (next) => {
    rows.value = next;
    return nextTick();
  });
}
