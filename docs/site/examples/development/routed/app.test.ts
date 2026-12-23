import { expect, test } from "vitest";
import { Application } from "./app.js";

function initialStore() {
  const effects = new Application({}).handle({ id: "init", payload: null });
  const store = {};
  for (const effect of effects) {
    if (effect.type === "store") Object.assign(store, { [effect.payload.key]: effect.payload.data });
  }
  return store;
}

test("init prepares both lists before starting the router", () => {
  expect(new Application({}).handle({ id: "init", payload: null })).toEqual([
    { type: "store", payload: { key: "products", data: { loaded: false, items: [] } } },
    { type: "store", payload: { key: "shops", data: { loaded: false, items: [] } } },
    { type: "router", payload: null },
  ]);
});

test.each(["products", "shops"])("the request names the reply for %s", name => {
  const effects = new Application(initialStore()).handle({ id: "route", payload: "/market/" + name });
  const request = effects.find(effect => effect.type === "http")!;
  expect(request.payload).toEqual({ id: "load." + name, path: name });
});

test("go delegates the path to the router", () => {
  const app = new Application(initialStore());
  expect(app.handle({ id: "go", payload: "/admin/shops" })).toEqual([
    { type: "router", payload: "/admin/shops" },
  ]);
});

test("editing and cancelling a shop leave its stored city unchanged", () => {
  const shop = { name: "Pine", city: "Oslo", email: "sales@pine.example" };
  const app = new Application({
    route: { area: "admin", name: "shops" },
    shops: { loaded: true, items: [shop] },
  });
  const edit = app.handle({ id: "edit", payload: 0 });
  const cancel = app.handle({ id: "cancel", payload: null });
  expect(edit).toMatchObject([{ type: "dom", payload: { nodes: [{ tag: "form" }] } }]);
  expect(cancel).toMatchObject([{ type: "dom", payload: { nodes: [{ tag: "table" }] } }]);
  expect(shop.city).toBe("Oslo");
});

test("late products go to the store without redrawing shops", () => {
  const store = { ...initialStore(), route: { area: "market", name: "shops" } };
  const data = [{ name: "Mouse", stock: 8, price: 24.5 }];
  expect(new Application(store).handle({ id: "load.products", payload: data })).toEqual([
    { type: "store", payload: { key: "products", data: { loaded: true, items: data } } },
  ]);
});

test("a late response cannot overwrite edits", () => {
  const store = { ...initialStore(), route: { area: "admin", name: "shops" }, shops: { loaded: true, items: [{ city: "Riga" }] } };
  expect(new Application(store).handle({ id: "load.shops", payload: [] })).toEqual([]);
});

test("the public catalog ignores edit, save and remove messages", () => {
  const store = { ...initialStore(), route: { area: "market", name: "products" } };
  const app = new Application(store);
  expect(app.handle({ id: "edit", payload: 0 })).toEqual([]);
  expect(app.handle({ id: "save", payload: {} })).toEqual([]);
  expect(app.handle({ id: "remove", payload: 0 })).toEqual([]);
});

test("remove updates the store and table immediately", () => {
  const shops = [{ name: "Pine", city: "Oslo", email: "sales@pine.example" }];
  const store = { ...initialStore(), route: { area: "admin", name: "shops" }, shops: { loaded: true, items: shops } };
  expect(new Application(store).handle({ id: "remove", payload: 0 })).toMatchObject([
    { type: "store", payload: { key: "shops", data: { loaded: true, items: [] } } },
    { type: "dom" },
  ]);
  expect(shops).toHaveLength(1);
});

test("an empty loaded list stays empty when returning to the storefront", () => {
  const store = { shops: { loaded: true, items: [] } };
  const effects = new Application(store).handle({ id: "route", payload: "/market/shops" });
  expect(effects.map(effect => effect.type)).toEqual(["store", "dom", "dom"]);
});

test.each([null, "", "/admin/missing"])("the application defaults to products for %s", path => {
  const app = new Application(initialStore());
  const effects = app.handle({ id: "route", payload: path });
  expect(effects[0]).toMatchObject({
    type: "store", payload: { key: "route", data: { area: "market", name: "products" } },
  });
});

test("saving a price preserves the original product", () => {
  const mouse = { name: "Mouse", price: 24.5, stock: 8 };
  const app = new Application({
    route: { area: "admin", name: "products" },
    products: { loaded: true, items: [mouse] },
  });

  const effects = app.handle({
    id: "save", payload: { index: 0, price: "29.90", stock: "8" },
  });

  expect(effects).toMatchObject([
    { type: "store", payload: {
      key: "products", data: { items: [{ ...mouse, price: 29.9 }] },
    } },
    { type: "dom", payload: { target: ".records" } },
  ]);
  expect(mouse.price).toBe(24.5);
});
