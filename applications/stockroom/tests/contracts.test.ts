import { expect, test } from "vitest";
import {
  attachChild,
  createApp,
  definePlugin,
  type Message,
} from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { Inventory } from "../frontend/app.ts";
import {
  template as inventory,
  type Handlers as InventoryHandlers,
  type Props as InventoryProps,
} from "../frontend/app.pavlus";
import view, {
  template,
  type Handlers,
  type Props,
} from "../frontend/editor.pavlus";
import { draft } from "../frontend/editor.ts";
import {
  display,
  initial,
  productRow,
  type Row,
  type State,
} from "../frontend/model.ts";

test("the inventory template sends either a row ID or an empty click to edit", () => {
  const row = productRow({
    id: 5,
    name: "Display",
    stock: 8,
    category: "Displays",
    cents: 11999,
    location: "B-03",
  });
  const state = { ...initial(), loading: false, rows: [row] };
  const data = display(state) satisfies InventoryProps<Row>;
  expect(inventory.render(data).length).toBeGreaterThan(0);
  const handlers: InventoryHandlers<Row, State> = new Inventory();
  const click = { id: "edit", event: { type: "click" } } as const;
  expect(handlers.edit({ ...click, payload: row.id }, state)[0]).toMatchObject({
    value: { editor: { id: 5, open: true, create: false } },
  });
  expect(handlers.edit(click, state)[0]).toMatchObject({
    value: { editor: { open: true, create: true } },
  });
});

test("the compiled editor accepts draft data and exposes local event payloads", () => {
  expect(template).toBe(view);
  const before = { ...draft(), open: true } satisfies Props;
  const handlers = {
    key: () => [],
    close: () => [],
    save: () => [],
    field(message) {
      const field: keyof Props = message.payload;
      return [store.set(field, message.event.value)];
    },
  } satisfies Handlers;
  const [effect] = handlers.field({
    id: "field",
    payload: "quantity",
    event: { type: "input", value: "12" },
  });
  expect(effect).toMatchObject({ path: "quantity", value: "12" });
  expect(
    handlers.field({
      id: "field",
      payload: "direction",
      event: { type: "change", value: "out" },
    })[0],
  ).toMatchObject({ path: "direction", value: "out" });
  expect(view.render(before).length).toBeGreaterThan(0);
  expect(view.diff(before, { ...before, quantity: "12" })).toMatchObject([
    { op: "attr", name: "value", value: "12" },
  ]);
});

test("an installed child can issue a custom reply during Stockroom startup and detach safely", () => {
  const inventory = new Inventory();
  const state = createStorePlugin(initial());
  let ready = false;
  let signal: AbortSignal | undefined;
  const detach = attachChild(inventory, "review", {
    key: "editor",
    component: (m: Message) =>
      m.id === "check"
        ? [{ plugin: "reviewer", type: "check", onResult: "checked" }]
        : m.id === "checked"
          ? [store.set("note", m.payload)]
          : [],
  });
  const reviewer = definePlugin({
    name: "reviewer",
    replies: ["onResult"],
    init() {
      ready = true;
    },
    handle(e, c) {
      expect(ready).toBe(true);
      expect(e.onResult).toBe("review.checked");
      signal = c.signal;
      c.dispatch({ id: String(e.onResult), payload: "Review complete" });
    },
  });
  const app = createApp({
    app: inventory,
    plugins: [
      {
        name: "start",
        init(c) {
          c.dispatch({ id: "review.check" });
        },
        handle() {},
      },
      state,
      reviewer,
    ],
  });
  expect(state.getState().editor.note).toBe("Review complete");
  expect(signal?.aborted).toBe(false);
  detach();
  expect(signal?.aborted).toBe(true);
  app.dispose();
});
