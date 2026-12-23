import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { compile } from "./core/templating.js";
import { template } from "./table.js";

test("table.js matches the current HTML source", () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  expect(read("table.js")).toBe(compile(read("table.html")));
});

test("the compiled template repeats rows and preserves the Load action", () => {
  const products = [
    { name: "<b>Mouse</b>", price: "$24.50", stock: 0 },
    { name: "Keyboard", price: "$49.00", stock: 12 },
  ];
  const [table, button] = template({ products });
  expect(table.children[1]).toMatchObject({
    tag: "tbody",
    children: products.map(item => ({
      tag: "tr",
      children: [item.name, item.price, item.stock].map(value => ({ tag: "td", children: [value] })),
    })),
  });
  expect(button).toMatchObject({ attrs: { type: "button" }, events: { click: { id: "load" } } });
});

test("both steps use the same template engine", () => {
  const read = (step: string) =>
    readFileSync(new URL(`../${step}/core/templating.js`, import.meta.url), "utf8");
  expect(read("routed")).toBe(read("layers"));
});

test.each(["layout", "menu", "table", "form"])("%s.js matches its HTML template", name => {
  const read = (ext: string) =>
    readFileSync(new URL(`../routed/templates/${name}.${ext}`, import.meta.url), "utf8");
  expect(read("js")).toBe(compile(read("html")));
});
