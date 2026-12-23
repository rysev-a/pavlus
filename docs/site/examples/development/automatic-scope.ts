import { createApp, namespace, type Message } from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import type {Plugin} from "@pavlus/core";
import { lifetimeOf } from "@pavlus/devtools/scope";

type Board = { cards: Record<string, { title: string }> };
const card = namespace<Board, { title: string }>(
  "card",
  ({ id }) => (id === "save" ? [{ plugin: "delay", type: "start" }] : []),
  { each: "cards" },
);

function board(message: Message, state: Board) {
  if (message.id === "close7") return [store.remove("cards.7")];
  return card(message, state);
}

export function startBoard(onFinish: (scope: string) => void) {
  const delay: Plugin = {
    handle(_, dispatch) {
      const { signal, scope } = lifetimeOf(dispatch)!;
      const stop = () => clearTimeout(timer);
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", stop);
        onFinish(scope);
      }, 100);
      signal.addEventListener("abort", stop, { once: true });
    },
  };
  const state: Board = {
    cards: { 7: { title: "Sketch" }, 8: { title: "Draft" } },
  };
  return createApp({
    app: board,
    plugins: { store: createStorePlugin(state), delay },
  });
}
