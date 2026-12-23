import { expect, test } from "vitest";
import { plan } from "../app/text.ts";

test("the compiled patch includes a position alongside its compatibility ID", () => {
  const { patches, orders } = plan("edit", "Bob");
  expect(patches).toEqual([{ op: "text", at:[0,1], id: "3", text: "User Bob" }]);
  expect(orders).toEqual([{ op: "text", at: [0, 1], text: "User Bob" }]);
});

test.each(["insert", "remove"] as const)(
  "the %s patch comes before the text write",
  (scenario) => {
    const { patches, orders } = plan(scenario, "Milk");
    const insert = scenario === "insert";
    expect(patches.map((p) => p.op)).toEqual([
      insert ? "insert" : "clear",
      "text",
    ]);
    expect(orders.map((o) => o.op)).toEqual([scenario, "text"]);
    expect(patches[1]).toEqual({ op: "text", at:[0,insert?4:3], id: "5", text: "Milk" });
    expect(orders[1]).toEqual({
      op: "text",
      at: [0, insert ? 2 : 1],
      text: "Milk",
    });
  },
);

test("removing a sibling alone needs no text write", () => {
  const { patches, orders } = plan("remove", "Tea");
  expect(patches.map((p) => p.op)).toEqual(["clear"]);
  expect(orders.map((o) => o.op)).toEqual(["remove"]);
});

test("equal text produces no patch even on a new state object", () => {
  const { prev, next, patches, orders } = plan("edit", "Ann");
  expect(prev).not.toBe(next);
  expect(patches).toEqual([]);
  expect(orders).toEqual([]);
});

test("an outside edit is invisible to both pure diff functions", () => {
  const outside = plan("outside", "Bob");
  const ordinary = plan("edit", "Bob");
  expect(outside.patches).toEqual(ordinary.patches);
  expect(outside.orders).toEqual(ordinary.orders);
});
