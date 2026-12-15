import { expect, it } from "vitest";
import { createApp, type Effect } from "./mod.ts";

it("keeps request context separate when the app reuses an effect", () => {
  const query = { plugin: "pg", type: "query" };
  const traced: Effect[] = [];
  const handled: Effect[] = [];
  const app = createApp({
    app: () => [query],
    onStep: (_message, effects) => traced.push(...effects),
    plugins: [{ name: "pg", handle: (effect) => handled.push(effect) }],
  });

  app.dispatch({ id: "projects.list", ctx: { rid: "first" } });
  app.dispatch({ id: "projects.list", ctx: { rid: "second" } });
  app.dispose();

  expect(handled).toEqual([
    { ...query, ctx: { rid: "first" } },
    { ...query, ctx: { rid: "second" } },
  ]);
  expect(traced).toEqual(handled);
  expect(query).not.toHaveProperty("ctx");
});
