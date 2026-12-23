import {
  type ComponentFn,
  type Effect,
  mapEffects,
  namespace,
} from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { boardScope, cardScope, cardView } from "./views.ts";

export type Card = { title: string; status: string };
type Board = { items: Record<string, Card> };
export type State = { board: Board; theme: string };

// All names here are local. This function can run on its own in a test.
export const card: ComponentFn<Card> = (message, state) => {
  switch (message.id) {
    case "rename":
      return [store.set("title", state.title + " v2", { onSuccess: "paint" })];
    case "cancel":
      return state.status === "Saving"
        ? [
            http.cancel("save"),
            store.set("status", "Draft", { onSuccess: "paint" }),
          ]
        : [];
    case "save":
      return [
        http.request({
          id: "save",
          url: "/save",
          method: "POST",
          body: { title: state.title },
          onSuccess: "saved",
          onError: "failed",
        }),
        store.set("status", "Saving", { onSuccess: "paint" }),
      ];
    case "saved":
    case "failed":
      return [
        store.set("status", message.id === "saved" ? "Saved" : "Failed", {
          onSuccess: "paint",
        }),
      ];
    case "paint": {
      const { prev, next } = message.payload as { prev: Card; next: Card };
      return [DomPlugin.update(cardView.diff(prev, next))];
    }
    default:
      return [];
  }
};

// App policy. Qualify request and cancel IDs together. The framework
// already handled onSuccess and onError inside namespace.
export function prefixHttp(effects: Effect[], base: string): Effect[] {
  return effects.map((effect) => {
    if (effect.plugin !== "http") return effect;
    const id = base.slice(1).replaceAll("/", ".") + "." + effect.id;
    if (effect.type === "cancel") return { ...effect, id };
    if (effect.type === "request")
      return { ...effect, id, url: base + effect.url };
    return effect;
  });
}

export type Level = "App" | "Board" | "Card";
export type Inspect = <S>(
  level: Level,
  handler: ComponentFn<S>,
) => ComponentFn<S>;

export function application(
  inspect: Inspect = (_, handler) => handler,
): ComponentFn<State> {
  const child = namespace<Board, Card>("card", inspect("Card", card), {
    each: "items",
    scope: cardScope,
  });
  const board = mapEffects(child, (effects, message) => {
    const key = message.id.split(".")[1];
    return prefixHttp(effects, "/cards/" + encodeURIComponent(key));
  });
  const parent = namespace<State, Board>("board", inspect("Board", board), {
    key: "board",
    scope: boardScope,
  });
  const app = mapEffects(parent, (effects) =>
    prefixHttp(effects, "/api/board"),
  );
  return inspect("App", app);
}
