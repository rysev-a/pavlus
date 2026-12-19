import { mount as create, flushSync } from "svelte";
import List from "./List.svelte";

export function mount(root) {
  const list = create(List, { target: root });
  return (rows) => flushSync(() => list.replace(rows));
}
