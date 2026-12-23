import { expect, test } from "vitest";
import { app } from "./app.js";

test("the first render has no products", () => {
  const [dom] = app({ id: "init" });
  expect(dom).toMatchObject({
    type: "dom",
    payload: { op: "replaceChildren", nodes: [
      { tag: "table", children: [{ tag: "thead" }, { tag: "tbody", children: [] }] },
      { tag: "button" },
    ] },
  });
});

test("Load asks for products", () => {
  expect(app({ id: "load" })).toEqual([
    { type: "http", payload: "products" },
  ]);
});

test("loaded keeps the price numeric in the store and formats it for the table", () => {
  const mouse = { name: "Mouse", price: 24.5, stock: 8 };

  const [store, dom] = app({ id: "loaded", payload: [mouse] });
  expect(store).toMatchObject({ type: "store", payload: { data: [{ price: 24.5 }] } });
  expect(dom).toMatchObject({
    type: "dom",
    payload: {
      op: "replaceChildren",
      target: "tbody",
      nodes: [{ tag: "tr", children: [
        { tag: "td" },
        { tag: "td", children: ["$24.50"] },
        { tag: "td" },
      ] }],
    },
  });
});
