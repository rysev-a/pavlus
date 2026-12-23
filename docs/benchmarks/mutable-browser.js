import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { originalStore, template } from "./mutable-list.js";

export function mount(size, mode, maxHistory, storeOnly = false, copyAt) {
  const root = document.body.appendChild(document.createElement("main"));
  const state = {
    rows: Array.from({ length: size }, (_, id) => ({ id, name: "Row " + id })),
  };
  const mutable = mode === "mutable";
  const model = mutable
    ? originalStore(state, maxHistory, copyAt)
    : createStorePlugin(state, {
        maxHistory,
        trackChanges: !storeOnly && mode === "diff",
      });
  const dom = new DomPlugin();
  const app = createApp({
    getState: model.getState,
    plugins: { dom },
    app: () => [DomPlugin.mount(root, template)],
  });
  app.dispatch({ id: "mount" });
  const list = root.querySelector("ul");
  function commit(effects) {
    if (storeOnly) {
      for (const effect of effects) model.handle(effect);
      return;
    }
    const prev = model.getState();
    const operations = [];
    for (const effect of effects) {
      if (mutable) {
        const op = model.handle(effect);
        if (op) operations.push(op);
      } else {
        const before = model.getState();
        model.handle(effect);
        if (mode === "update" && before !== model.getState())
          operations.push(
            effect.type === "remove"
              ? { ...effect, removedId: before.rows[effect.path[1]].id }
              : effect,
          );
      }
    }
    const next = model.getState();
    const patches =
      mode === "diff"
        ? template.diff(prev, next, model.takeChanges(prev, next))
        : template.update(next, operations);
    dom.update(undefined, patches);
  }
  return {
    commit,
    list,
    model,
    paint: (ops) => dom.update(undefined, template.update(state, ops)),
    dispose() {
      app.dispose();
      root.remove();
    },
  };
}

export function verify() {
  const variants = ["diff", "update", "mutable"].map((mode) =>
    mount(6, mode, 1000),
  );
  const original = variants.map((v) => [...v.list.children]);
  const initial = variants[2].model.getState();
  const reference = structuredClone(initial);
  function check() {
    for (const [k, { list, model }] of variants.entries()) {
      if (JSON.stringify(model.getState()) !== JSON.stringify(reference))
        throw Error("Wrong store");
      if (list.children.length !== reference.rows.length)
        throw Error("Wrong length");
      reference.rows.forEach(({ name, id }, i) => {
        if (list.children[i].textContent !== name) throw Error("Wrong text");
        if (id < 6 && list.children[i] !== original[k][id])
          throw Error("Lost identity");
      });
    }
  }
  function send(...ops) {
    const { rows } = reference;
    for (const op of ops) {
      if (op.type === "set") rows[op.path[1]].name = op.value;
      if (op.type === "move") rows.splice(op.to, 0, rows.splice(op.from, 1)[0]);
      if (op.type === "insert") rows.splice(op.index, 0, { ...op.value });
      if (op.type === "remove") rows.splice(op.path[1], 1);
    }
    for (const v of variants) v.commit(ops);
    check();
  }
  for (let i = 0; i <= 6; i++) {
    send(store.insert("rows", i, { id: 8, name: "New" }));
    send(
      store.set(["rows", i, "name"], "Edited"),
      store.set(["rows", (i + 1) % 7, "name"], "Test"),
    );
    send(store.remove(["rows", i]));
  }
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 6; j++) send(store.move("rows", i, j));
  while (reference.rows.length) send(store.remove(["rows", 0]));
  const { model, list } = variants[2];
  if (model.getState() !== initial) throw Error("State was replaced");
  while (model.history.length) {
    const op = model.undo();
    // Replay inverse writes against the actual mounted DOM.
    variants[2].paint([op]);
  }
  if (
    list.children.length !== 6 ||
    [...list.children].some((el, i) => el.textContent !== "Row " + i)
  )
    throw Error("Undo failed");
  for (const v of variants) v.dispose();
}

export function measure(size, maxHistory, storeOnly, trial) {
  const modes = storeOnly ? ["diff", "mutable"] : ["diff", "update", "mutable"];
  const apps = [];
  for (let k = 0; k < modes.length; k++) {
    const j = (trial + k) % modes.length;
    apps[j] = mount(size, modes[j], maxHistory, storeOnly);
  }
  const mid = size / 2;
  const workloads = {
    edit: (n) => [[store.set(["rows", mid, "name"], "Edit " + n)]],
    batch16: (n) => [
      Array.from({ length: 16 }, (_, i) =>
        store.set(["rows", mid + i, "name"], "Batch " + n + "-" + i),
      ),
    ],
    move: () => [
      [store.move("rows", size - 1, 0)],
      [store.move("rows", 0, size - 1)],
    ],
    splice: () => [
      [store.insert("rows", mid, { id: size, name: "New" })],
      [store.remove(["rows", mid])],
    ],
  };
  const results = [];
  for (const [name, build] of Object.entries(workloads)) {
    const count = name === "batch16" ? 48 : name === "splice" ? 60 : 512;
    const commands = Array.from({ length: count }, (_, i) => build(i)).flat();
    const samples = modes.map(() => []);
    for (let round = 0; round < 20; round++) {
      for (let k = 0; k < modes.length; k++) {
        const j = (round + k) % modes.length;
        const { commit } = apps[j];
        const start = performance.now();
        for (const ops of commands) commit(ops);
        const us = ((performance.now() - start) * 1000) / commands.length;
        if (round >= 5) samples[j].push(us);
      }
    }
    for (const { list, model } of apps) {
      if (
        list.innerHTML !== apps[0].list.innerHTML ||
        JSON.stringify(model.getState()) !==
          JSON.stringify(apps[0].model.getState())
      )
        throw Error("Mismatch after " + name);
    }
    results.push({
      size,
      maxHistory,
      name,
      storeOnly,
      ...Object.fromEntries(
        modes.map((mode, i) => [mode, samples[i].sort((a, b) => a - b)]),
      ),
    });
  }
  for (const a of apps) a.dispose();
  return results;
}
