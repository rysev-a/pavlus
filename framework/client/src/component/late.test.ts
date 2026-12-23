import { expect, test } from "vitest";
import { storeEffector as store } from "../plugins/store/mod.ts";
import { attachChild, Component } from "./mod.ts";

class Host extends Component {}
test("late child captures its slice and bubbles its effect through a cached plan", () => {
  const root = new Host();
  const message = { id: "card.rename" };
  const state = { product: { title: "Sketch" } };
  expect(root.dispatch(message, state)).toEqual([]);
  const remove = attachChild(root, "card", {
    key: "product",
    component: (msg, s) => [
      store.set("title", s.title + " " + msg.id, { onSuccess: "saved" }),
    ],
  });
  expect(root.dispatch(message, state)).toEqual([
    expect.objectContaining({
      path: "product.title",
      value: "Sketch rename",
      onSuccess: "card.saved",
    }),
  ]);
  expect(new Host().dispatch(message, state)).toEqual([]);
  expect(() => attachChild(root, "card", { component: () => [] })).toThrow(
    /duplicate/,
  );
  remove();
  expect(root.dispatch(message, state)).toEqual([]);
  const next = attachChild(root, "card", {
    component: () => [store.set("other", 1)],
  });
  remove();
  expect(root.dispatch(message, state)).toHaveLength(1);
  next();
});
test("rejects ambiguous names and collisions with routes", () => {
  const host = new Host();
  host.routing = { "/shop": { name: "shop", component: () => [] } };
  for (const name of ["shop", "__proto__", "card.a", ""])
    expect(() => attachChild(host, name, { component: () => [] })).toThrow();
  expect(() => attachChild(host, "missing", {})).toThrow();
});
