import { expect, test } from "vitest";
import { createApp } from "../core/mod.ts";
import type { Message } from "../core/types.ts";
import {
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { Component } from "./mod.ts";

test("a trailing wildcard requires a dotted prefix and preserves the whole local message", () => {
  class Products extends Component {
    "store.updated.products.*"(message: Message) {
      return [store.set("last", message)];
    }
  }
  const products = new Products();
  const reply = {
    id: "store.updated.products.5.title",
    origin: "store",
    payload: { prev: "A", next: "B" },
  };
  expect(products.dispatch(reply, {})).toEqual([store.set("last", reply)]);
  for (const id of [
    "store.updated.products",
    "store.updated.products.",
    "store.updated.products..title",
    "store.updated.productsExtra.5",
    "store.updated.users.5",
  ]) {
    expect(products.dispatch({ id }, {}), id).toEqual([]);
  }
});

test("one handler wins in order of exact ID, longest prefix and catch-all", () => {
  class Base extends Component {
    "*"(msg: Message) {
      return [store.set("other", msg.id)];
    }
    "store.*"() {
      return [store.set("source", "store")];
    }
  }
  class Products extends Base {
    tag = "products";
    "store.updated.*" = () => [store.set("source", this.tag)];
    "store.updated.price"() {
      return [store.set("source", "price")];
    }
  }
  const products = new Products();
  const send = (id: string) => products.dispatch({ id }, {});
  expect(send("store.updated.price")).toEqual([store.set("source", "price")]);
  expect(send("store.updated.name")).toEqual([store.set("source", "products")]);
  expect(send("store.removed")).toEqual([store.set("source", "store")]);
  expect(send("refresh")).toEqual([store.set("other", "refresh")]);
  for (const id of [
    "view",
    "dispatch",
    "children",
    "routing",
    "_helper",
    "_hidden.save",
    "#private",
    "constructor",
    "toString",
  ]) {
    expect(send(id), id).toEqual([]);
  }
});

test("a matching wildcard replaces the local default, unrelated defaults still run", () => {
  class Page extends Component {
    "preview.*"() {
      return [];
    }
  }
  const page = new Page();
  const payload = "/details";
  expect(page.dispatch({ id: "preview.navigate", payload }, {})).toEqual([]);
  expect(page.dispatch({ id: "other.navigate", payload }, {})).toMatchObject([
    { plugin: "router", type: "navigate" },
  ]);
});

test("the parent sees a keyed message before child dispatch and the child matches its local ID", () => {
  class Product extends Component {
    "edit.*"(msg: Message) {
      return [store.set("last", msg.id)];
    }
  }
  class Board extends Component {
    children = { product: { component: new Product(), each: "items" } };
    "product.*"(msg: Message) {
      return [store.set("seen", msg.id)];
    }
  }
  const effects = new Board().dispatch(
    { id: "product.5.edit.title" },
    { items: { 5: {} } },
  );
  expect(effects).toEqual([
    store.set("seen", "product.5.edit.title"),
    store.set("items.5.last", "edit.title"),
  ]);
});

test("an application can match store success messages only after writes that change state", () => {
  const state = createStorePlugin({
    products: { 5: { title: "Sketch" } },
    dirty: false,
  });
  class Board extends Component {
    rename({ payload }: Message) {
      const { id, title } = payload as { id: number; title: string };
      const path = `products.${id}.title`;
      return [store.set(path, title, { onSuccess: `store.updated.${path}` })];
    }
    "store.updated.products.*"() {
      return [store.set("dirty", true)];
    }
  }
  const seen: string[] = [];
  const app = createApp({
    app: new Board(),
    plugins: { store: state },
    onStep: (msg) => seen.push(msg.id),
  });
  app.dispatch({ id: "rename", payload: { id: 5, title: "Sketch" } });
  expect(state.getState().dirty).toBe(false);
  app.dispatch({ id: "rename", payload: { id: 5, title: "Updated" } });
  expect(state.getState()).toEqual({
    products: { 5: { title: "Updated" } },
    dirty: true,
  });
  expect(seen).toEqual(["rename", "rename", "store.updated.products.5.title"]);
  app.dispose();
});
