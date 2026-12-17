import { createApp, type Message } from "@pavlus/core";
import { expect, test } from "vitest";
import {
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { type ComponentFn, namespace } from "./mod.ts";

type Card = { title: string };
const initial = () => ({
  title: "App",
  board: {
    title: "Board",
    items: { 7: { title: "Sketch" }, 8: { title: "Draft" } },
  },
});
type State = ReturnType<typeof initial>;

test("the same recipe works alone and in a keyed child, including paint and undo", () => {
  const replies: Message[] = [];
  const rename = store.update<Card>(
    (d) => {
      d.title = "Saved";
    },
    { onSuccess: "redraw" },
  );
  const card: ComponentFn<Card> = (m) => {
    if (m.id === "rename") return [rename];
    replies.push(m);
    return [];
  };
  const base = initial();
  const local = createStorePlugin(base.board.items[7]);
  const standalone = createApp({ app: card, plugins: [local] });
  standalone.dispatch({ id: "rename" });
  const [expected] = replies.splice(0);
  expect(local.getState().title).toBe("Saved");
  standalone.dispose();

  const state = createStorePlugin(base);
  const board = namespace<State["board"], Card>("card", card, {
    each: "items",
    scope: "#/4",
  });
  const app = createApp({
    app: namespace<State, State["board"]>("board", board, {
      key: "board",
      scope: "/1",
    }),
    plugins: [state],
  });
  app.dispatch({ id: "board.card.7.rename" });
  expect(state.getState().title).toBe("App");
  expect(state.getState().board.title).toBe("Board");
  expect(state.getState().board.items[7]).toEqual(local.getState());
  expect(state.getState().board.items[8]).toBe(base.board.items[8]);
  app.dispatch({ id: "board.card.7.rename" }); // no change
  expect(replies).toEqual([expected]);
  expect(state.history).toHaveLength(1);
  expect(rename).not.toHaveProperty("path");
  app.perform(store.undo());
  expect(state.getState()).toEqual(base);
  app.dispose();
});

test("a row deleted by an earlier effect cannot be revived by a queued recipe", () => {
  const state = createStorePlugin(initial().board);
  let ran = false;
  const card = namespace(
    "card",
    () => [
      store.remove(""),
      store.update(() => {
        ran = true;
      }),
    ],
    { each: "items" },
  );
  const app = createApp({ app: card, plugins: [state] });
  app.dispatch({ id: "card.7.remove" });
  expect(ran).toBe(false);
  expect(state.getState().items).not.toHaveProperty("7");
  expect(state.history).toHaveLength(1);
  app.dispose();
});

test("relative recipe paths compose with parent keys and never draft parent props", () => {
  const base = { panel: { stats: [{ count: 1 }] }, shared: { count: 9 } };
  const state = createStorePlugin(base);
  const local = store.update<{ count: number }>(
    (draft) => {
      draft.count++;
    },
    { path: ["stats", 0] },
  );
  const shared = store.update<{ count: number }>(
    (draft) => {
      draft.count++;
    },
    { path: "shared" },
  );
  const panel = namespace<typeof base, typeof base.panel>(
    "panel",
    () => [local, shared],
    {
      key: "panel",
      props: (s) => ({ shared: s.shared }),
    },
  );
  const app = createApp({ app: panel, plugins: [state] });
  app.dispatch({ id: "panel.increment" });
  expect(state.getState().panel.stats[0].count).toBe(2);
  expect(state.getState().shared).toBe(base.shared);
  expect(state.history).toHaveLength(1);
  expect(state.history[0].effect).toMatchObject({
    path: ["panel", "stats", 0],
  });
  app.perform(store.undo());
  expect(state.getState()).toEqual(base);
  app.dispose();
});
