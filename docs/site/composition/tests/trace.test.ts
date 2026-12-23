// @vitest-environment jsdom
import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { createStorePlugin, storeEffector } from "@pavlus/client/plugins/store";
import { expect, test } from "vitest";
import { application, card, prefixHttp, type State } from "../app/modules.ts";
import { trace } from "../app/trace.ts";
import { appView, boardScope, cardScope } from "../app/views.ts";

test.each(["7", "8"])(
  "a click reaches only the chosen child %s",
  async (key) => {
    const { passes, initial, final, rendered, steps } = await trace(
      "save",
      key,
    );
    const sibling = key === "7" ? "8" : "7";
    const first = passes[0];
    expect(steps.slice(0, 8).map((s) => s.direction)).toEqual([
      "capture",
      "capture",
      "capture",
      "bubble",
      "bubble",
      "bubble",
      "perform",
      "perform",
    ]);
    expect(first.calls.map((c) => c.message.id)).toEqual([
      "board.card." + key + ".save",
      "card." + key + ".save",
      "save",
    ]);
    expect(first.calls[1].state).toBe(initial.board);
    expect(first.calls[2].state).toBe(initial.board.items[key]);
    expect(first.calls[2].effects[0]).toMatchObject({
      url: "/save",
      id: "save",
      onSuccess: "saved",
      onError: "failed",
    });
    expect(first.calls[1].effects[0]).toMatchObject({
      url: "/cards/" + key + "/save",
      onSuccess: "card." + key + ".saved",
    });
    expect(first.effects[0]).toMatchObject({
      url: "/api/board/cards/" + key + "/save",
      id: "api.board.cards." + key + ".save",
      onSuccess: "board.card." + key + ".saved",
      onError: "board.card." + key + ".failed",
    });
    expect(first.effects[1]).toMatchObject({
      path: "board.items." + key + ".status",
      onSuccess: "board.card." + key + ".paint",
    });
    expect(passes.map((p) => p.calls[2].message.id)).toEqual([
      "save",
      "paint",
      "saved",
      "paint",
    ]);
    expect(passes[1].calls[2].message.payload).toEqual({
      changes: [{ type: "set", path: "status" }],
      prev: initial.board.items[key],
      next: { ...initial.board.items[key], status: "Saving" },
    });
    const paint = passes[3].calls;
    expect(paint[2].effects[0].patches).toEqual([
      { op: "text", at: [0, 1, 0], text: "Saved", id: "4" },
    ]);
    expect(paint[0].effects[0].patches).toEqual([
      {
        op: "text",
        text: "Saved",
        at: [0, 1, 0],
        id: boardScope + cardScope.replace("#", "#" + key) + "4",
      },
    ]);
    expect(final.board.items[key].status).toBe("Saved");
    expect(final.board.items[sibling]).toBe(initial.board.items[sibling]);
    expect(rendered).toEqual(Object.values(final.board.items));
  },
);
test("a failed request returns to the same child's failure handler", async () => {
  const { passes, final, rendered } = await trace("fail", "8");
  expect(passes[2].calls[2].message).toMatchObject({
    id: "failed",
    payload: { status: 503 },
  });
  expect(final.board.items["8"].status).toBe("Failed");
  expect(rendered).toEqual(Object.values(final.board.items));
});
test("local edits only need the store and DOM", async () => {
  const { passes, rendered } = await trace("rename", "7");
  expect(passes.flatMap((p) => p.effects.map((e) => e.plugin))).toEqual([
    "store",
    "dom",
  ]);
  expect(rendered[0].title).toBe("Sketch v2");
});
test("a stale response stops at the board", async () => {
  const { passes, initial, final, rendered } = await trace("removed", "7");
  expect(passes[0].calls.map((c) => c.level)).toEqual(["App", "Board"]);
  expect(passes[0].effects).toEqual([]);
  expect(final).toBe(initial);
  expect(rendered).toEqual([initial.board.items["8"]]);
});
test("a reply after reordering paints the original card in its new position", async () => {
  // The example renders Object.entries in insertion order for these string keys.
  const initial: State = {
    theme: "light",
    board: {
      items: {
        first: { title: "Sketch", status: "Draft" },
        last: { title: "Layout", status: "Draft" },
      },
    },
  };
  const store = createStorePlugin(initial);
  const http = createHttpPlugin({
    fetch: async () => Response.json({ ok: true }),
  });
  const host = document.createElement("div");
  const app = createApp<State>({
    app: application(),
    plugins: { store, http, dom: new DomPlugin() },
  });
  try {
    app.perform(DomPlugin.mount(host, appView));
    const [first, last] = host.querySelectorAll("article");
    last.querySelector("button")!.click();
    expect(last.querySelector("span")!.textContent).toBe("Saving");

    // Let the parent move the row before the async HTTP response arrives.
    const before = store.getState();
    const { items } = before.board;
    app.perform(
      storeEffector.set("board.items", {
        last: items.last,
        first: items.first,
      }),
    );
    const changes = appView.diff(before, store.getState());
    expect(changes.map((p) => p.op)).toEqual(["move"]);
    app.perform(DomPlugin.update(changes));
    expect(host.querySelector("article")).toBe(last);
    await http.settled();
    expect(host.querySelector("article")).toBe(last);
    expect(last.querySelector("span")!.textContent).toBe("Saved");
    expect(first.querySelector("span")!.textContent).toBe("Draft");
  } finally {
    app.dispose();
  }
});
test("parent policy scopes cancellation and leaves other plugins untouched", () => {
  const effects = card({ id: "save" }, { title: "Test", status: "Draft" });
  const cancel = { plugin: "http", type: "cancel", id: "save" };
  const scoped = prefixHttp([...effects, cancel], "/cards/7");
  expect(scoped[0].id).toBe(scoped[2].id);
  expect(scoped[1]).toBe(effects[1]);
  expect(effects[0].url).toBe("/save");
  expect(
    application()(
      { id: "other.save" },
      { board: { items: {} }, theme: "dark" },
    ),
  ).toEqual([]);
});

test("concurrent saves keep independent cancellation and reply paths", async () => {
  const state = createStorePlugin<State>({
    theme: "light",
    board: {
      items: {
        7: { title: "Sketch", status: "Draft" },
        8: { title: "Layout", status: "Draft" },
      },
    },
  });
  const http = createHttpPlugin({
    fetch: async (url) => Response.json({ saved: String(url) }),
  });
  const replies: unknown[] = [];
  const app = createApp<State>({
    app: application(),
    plugins: { store: state, http, dom: new DomPlugin() },
    onStep(msg) {
      if (msg.id.endsWith(".saved")) replies.push([msg.id, msg.payload]);
    },
  });
  const host = document.createElement("div");
  try {
    app.perform(DomPlugin.mount(host, appView));
    for (const key of ["7", "8"])
      app.dispatch({ id: "board.card." + key + ".save" });
    expect(http.pending()).toHaveLength(2);
    app.dispatch({ id: "board.card.7.cancel" });
    expect(http.pending()).toEqual(["api.board.cards.8.save"]);
    await http.settled();
    expect(replies).toEqual([
      [
        "board.card.8.saved",
        { status: 200, data: { saved: "/api/board/cards/8/save" } },
      ],
    ]);
    expect(state.getState().board.items["7"].status).toBe("Draft");
    expect(state.getState().board.items["8"].status).toBe("Saved");
  } finally {
    app.dispose();
  }
});
