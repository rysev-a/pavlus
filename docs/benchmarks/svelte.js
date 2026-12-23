import { mount as create, flushSync } from "svelte";
import List from "./List.svelte";

export function mount(root, mode) {
  const targeted = mode === "targeted";
  const list = create(List, { target: root, props: { targeted } });
  if (targeted) return (action) => flushSync(() => list.apply(action));
  return (rows) => flushSync(() => list.replace(rows));
}
