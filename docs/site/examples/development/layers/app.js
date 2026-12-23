import { template, row } from "./table.js";

export function app(message) {
  const { id, payload } = message;
  switch (id) {
    case "init":
      return [{ type: "dom", payload: { op: "replaceChildren", nodes: template({ products: [] }) } }];
    case "load":
      return [{ type: "http", payload: "products" }];
    case "loaded": {
      const products = payload.map(product => ({
        ...product, price: "$" + product.price.toFixed(2),
      }));
      return [
        { type: "store", payload: { key: "products", data: payload } },
        {
          type: "dom",
          payload: { op: "replaceChildren", target: "tbody", nodes: products.map(row) },
        },
      ];
    }
    default:
      return [];
  }
}
