import { mount as mountStore } from "./store-plugin.js";

export async function mount(root, mode) {
  const module = await WebAssembly.compileStreaming(fetch("/rows.wasm"));
  const app = mountStore(root, module, mode === "targeted", { rows: [] });
  return mode === "targeted"
    ? app.dispatch
    : (rows) => app.dispatch({ type: "snapshot", rows });
}
