import { type Effect, type Message, viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { mountComponent } from "../shared/mount.ts";
import { listing } from "../scripts/highlight.ts";
import template from "./history.pavlus";

type Entry = { id: number; label: string; tokens: ReturnType<typeof listing> };
type State = { entries: Entry[] };
export function messageHistory(root: Element) {
  const view = viewOf(template, {
    select: ({ entries }: State) => ({ entries, count: entries.length }),
  })!;
  const app = mountComponent<State>(
    root,
    { entries: [] },
    view,
    (msg, { entries }) => {
      if (msg.id === "clear") return [store.set("entries", [])];
      if (msg.id !== "record") return [];
      const { message, effects } = msg.payload as {
        message: Message;
        effects: Effect[];
      };
      const actions = effects.map((e) => e.plugin + "." + e.type).join(", ");
      const entry = {
        id: (entries[0]?.id ?? 0) + 1,
        label: message.id + " → " + (actions || "[]"),
        tokens: listing("JSON", JSON.stringify(msg.payload, null, 2)),
      };
      return [store.set("entries", [entry, ...entries.slice(0, 23)])];
    },
  );
  return {
    clear() {
      app.dispatch({ id: "clear" });
    },
    observe(message: Message, effects: Effect[]) {
      if (message.id === "mounted") return;
      app.dispatch({ id: "record", payload: { message, effects } });
      root.querySelector("#events")!.scrollTop = 0;
    },
  };
}
