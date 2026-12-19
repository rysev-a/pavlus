import { createApp, h, nextTick, shallowRef } from "vue";

export function mount(root) {
  const rows = shallowRef([]);
  createApp({
    render: () =>
      h(
        "ul",
        rows.value.map((row) => h("li", { key: row.id }, row.name)),
      ),
  }).mount(root);
  return (next) => {
    rows.value = next;
    return nextTick();
  };
}
