import { mount as create, flushSync } from "svelte";
import Dashboard from "./Dashboard.svelte";

export function mount(root, mode, initial) {
  const app = create(Dashboard, {
    target: root,
    props: { initial, targeted: mode === "targeted" },
  });
  return (input) => flushSync(() => app.update(input));
}
