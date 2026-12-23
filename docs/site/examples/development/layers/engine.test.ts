import { expect, test, vi } from "vitest";
import { row } from "./table.js";
import { app } from "./app.js";
import { run } from "./core/engine.js";
import { Store } from "./core/helpers/store.js";

test("loaded products are saved and displayed", () => {
  const dom = { subscribe: vi.fn(), handle: vi.fn() };
  const http = { subscribe: vi.fn(), handle: vi.fn() };
  const store = new Store();
  const next = run(app, { dom, store, http });
  const products = [{ name: "Mouse", price: 24.5, stock: 8 }];

  next({ id: "init" });
  dom.subscribe.mock.calls[0][0]({ id: "load" });
  expect(http.handle).toHaveBeenCalledWith("products");
  http.subscribe.mock.calls[0][0]({ id: "loaded", payload: products });
  expect(store).toHaveProperty("products", products);
  expect(dom.handle).toHaveBeenLastCalledWith({
    op: "replaceChildren",
    target: "tbody",
    nodes: [row({ name: "Mouse", price: "$24.50", stock: 8 })],
  });
  expect(store).toHaveProperty("products.0.price", 24.5);
});

test("the store uses the key supplied by the app", () => {
  const store = new Store();
  store.handle({ key: "title", data: "Products" });
  expect(store).toHaveProperty("title", "Products");
});
