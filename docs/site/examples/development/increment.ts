import type { Effect, Message, View } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import type { Count } from "./counter.ts";

export function increment(view: View<Count>) {
  return (message: Message, prev: Count): Effect[] => {
    if (message.id !== "increment") return [];

    const next = { count: prev.count + 1 };
    return [store.set(next), DomPlugin.update(view.diff(prev, next))];
  };
}
