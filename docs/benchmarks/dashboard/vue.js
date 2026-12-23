import { createApp, h, nextTick, shallowRef } from "vue";
import { immutable } from "./model.js";

const Chart = ({ bars }) =>
  h(
    "div",
    { class: "bars" },
    bars.map((bar) =>
      h("i", { key: bar.id, style: { height: bar.height + "%" } }),
    ),
  );

export function mount(root, mode, initial) {
  const state = shallowRef(initial);
  createApp({
    render() {
      const data = state.value;
      return h("section", { class: "traffic" }, [
        h("div", { class: "metrics" }, [
          h("div", ["Requests", h("b", data.requests)]),
          h("div", ["Online", h("b", data.online)]),
          h("div", ["Latency", h("b", data.latency + " ms")]),
          h("div", ["Errors", h("b", data.errors)]),
        ]),
        h(Chart, { bars: data.bars }),
        data.alert && h("aside", "High error rate"),
      ]);
    },
  }).mount(root);
  return immutable(initial, mode, (data) => {
    state.value = data;
    return nextTick();
  });
}
