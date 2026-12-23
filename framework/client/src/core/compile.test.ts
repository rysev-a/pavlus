// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { compileToView } from "../compiler/mod.ts";
import { storeEffector as store } from "../plugins/store/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";
import { compileApp } from "./compile.ts";
import { createApp } from "./mod.ts";

function fixture() {
  const initial = {
    rows: [
      { id: 1, name: "Ada" },
      { id: 2, name: "Ben" },
    ],
  };
  const view = compileToView(
    "ul\n  for row in rows key row.id\n    li {row.name}",
  );
  const diff = vi.spyOn(view, "diff");
  const plan = compileApp({
    initial,
    view,
    handlers: {
      rename: () => [store.set("rows.0.name", "Cleo")],
      move: () => [store.move("rows", 1, 0)],
      batch: () => [
        store.move("rows", 1, 0),
        store.set("rows.1.name", "Dan", { onSuccess: "saved" }),
      ],
      later: () => [store.set("rows.0.name", "Delayed")],
      paint: () => [DomPlugin.commit()],
      undo: () => [store.undo()],
      recipe: () => [
        store.update<typeof initial>((s) => {
          s.rows[1].name = "Edited";
        }),
      ],
      saved: () => [],
    },
    render: ["rename", "move", "batch", "recipe", "undo"],
  });
  const mount = document.createElement("main");
  const calls: string[] = [];
  const app = createApp({
    ...plan,
    mount,
    onStep: (m, effects) =>
      calls.push(m.id + ":" + effects.map((e) => e.type).join(",")),
  });
  calls.length = 0;
  return { mount, app, plan, diff, calls, initial };
}
it("sends a store write and direct commit, skipping no-ops and preserving row identity", () => {
  const { app, mount, calls, diff, initial, plan } = fixture();
  const first = mount.querySelector("li");
  expect(
    plan.app.dispatch({ id: "rename" }, initial).map((e) => e.type),
  ).toEqual(["set", "commit"]);
  expect(plan.store.getState()).toBe(initial);
  app.dispatch({ id: "rename" });
  app.dispatch({ id: "rename" });
  expect(calls).toEqual(["rename:set,commit", "rename:set,commit"]);
  expect(diff).toHaveBeenCalledTimes(1);
  expect(diff.mock.calls[0][2]).toEqual([{ type: "set", path: "rows.0.name" }]);
  app.dispatch({ id: "move" });
  expect(mount.textContent).toBe("BenCleo");
  expect(mount.querySelectorAll("li")[1]).toBe(first);
  app.dispose();
});
it("commits once for several writes, keeps replies, and falls back on undo and recipes", () => {
  const { app, mount, calls, diff } = fixture();
  app.dispatch({ id: "batch" });
  expect(calls).toEqual(["batch:move,set,commit", "saved:"]);
  expect(diff).toHaveBeenCalledTimes(1);
  expect(diff.mock.calls[0][2]).toMatchObject([
    { type: "move" },
    { type: "set" },
  ]);
  expect(mount.textContent).toBe("BenDan");
  app.dispatch({ id: "undo" });
  expect(mount.textContent).toBe("BenAda");
  app.dispatch({ id: "recipe" });
  expect(mount.textContent).toBe("BenEdited");
  expect(Array.isArray(diff.mock.calls[2][2])).toBe(false);
  app.dispose();
});
it("only commits when requested, including after skipped writes", () => {
  const { app, mount, diff } = fixture();
  app.dispatch({ id: "later" });
  expect(mount.textContent).toBe("AdaBen");
  app.dispatch({ id: "move" });
  expect(mount.textContent).toBe("BenDelayed");
  expect(diff.mock.calls[0][2]).toMatchObject([
    { type: "set" },
    { type: "move" },
  ]);
  app.dispatch({ id: "later" });
  app.dispatch({ id: "paint" });
  expect(mount.textContent).toBe("DelayedDelayed");
  app.dispose();
});
it("disabled history skips timestamps and undo records", () => {
  const now = vi.fn(() => 42);
  const plan = compileApp({
    initial: { n: 0 },
    view: compileToView("p {n}"),
    history: { maxHistory: 0, now },
    handlers: {
      inc: (_, s) => [store.set("n", s.n + 1)],
      draft: () => [
        store.update<{ n: number }>((s) => {
          s.n++;
        }),
      ],
    },
    render: ["inc", "draft"],
  });
  const mount = document.createElement("main");
  const app = createApp({ ...plan, mount });
  app.dispatch({ id: "inc" });
  app.dispatch({ id: "draft" });
  expect(mount.textContent).toBe("2");
  expect(now).not.toHaveBeenCalled();
  expect(plan.store.history).toEqual([]);
  app.dispose();
});
