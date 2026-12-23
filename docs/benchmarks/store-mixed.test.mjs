import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { mutableStore, originalStore } from "./mutable-store.js";

test("mixed writes and capped undo match Pavlus after every command", () => {
  const make = () => ({
    rows: Array.from({ length: 300 }, (_, id) => ({ id, name: "row " + id })),
  });
  const reference = createStorePlugin(make());
  const models = [mutableStore(make()), originalStore(make())];
  let seed = 271;
  const pick = (n) =>
    Math.floor(
      ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * n,
    );
  function check() {
    for (const m of models) {
      assert.deepEqual(m.getState(), reference.getState());
      assert.equal(m.history.length, reference.history.length);
    }
  }
  for (let id = 300; id < 1500; id++) {
    const n = reference.getState().rows.length;
    const i = pick(n);
    const op = [
      store.insert("rows", pick(n + 1), { id, name: "insert " + id }),
      store.set(["rows", i, "name"], "edit " + id),
      store.move("rows", i, (i + 1 + pick(n - 1)) % n),
      store.remove(["rows", i]),
    ][pick(4)];
    reference.handle(op);
    for (const m of models) m.handle(op);
    check();
  }
  for (let i = 0; i < 1000; i++) {
    reference.handle(store.undo(1));
    for (const m of models) m.undo();
    check();
  }
});

test("end operations, the last removal and reinserting into an empty list", () => {
  const model = mutableStore({ rows: [] });
  for (const id of [1, 2, 3])
    model.handle(store.insert("rows", 0, { id, name: String(id) }));
  for (const i of [2, 0, 0]) model.handle(store.remove(["rows", i]));
  assert.deepEqual(model.getState().rows, []);
  for (let i = 0; i < 3; i++) model.undo();
  assert.deepEqual(
    model.getState().rows.map((r) => r.id),
    [3, 2, 1],
  );
  for (let i = 0; i < 3; i++) model.undo();
  assert.deepEqual(model.getState().rows, []);
});
