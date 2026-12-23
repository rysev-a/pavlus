import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { mutableStore, originalStore } from "./mutable-store.js";

// One shuffled group is 20 writes. Insertions and removals balance.
const workloads = {
  catalog: { set: 16, insert: 1, remove: 1, move: 2 },
  board: { set: 4, insert: 2, remove: 2, move: 12 },
  feed: { set: 2, insert: 9, remove: 9, move: 0 },
};
const variants = {
  current: (state, limit) => createStorePlugin(state, { maxHistory: limit }),
  original: originalStore,
  adaptive: mutableStore,
};
const row = (id) => ({ id, name: "Row " + id });

function scenario(size, name, seed) {
  const commands = [];
  const data = Array.from({ length: size }, (_, i) => row(i));
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const group = Object.entries(workloads[name]).flatMap(([type, count]) =>
    Array(count).fill(type),
  );
  let checkpoint;
  for (let block = 0; block < 60; block++) {
    for (let i = group.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [group[i], group[j]] = [group[j], group[i]];
    }
    for (const type of group) {
      const n = data.length;
      const index = random(n);
      const seq = commands.length;
      if (type === "set") {
        const i = name === "feed" ? random(30) : index;
        const value = "Edited " + seq;
        commands.push(store.set(["rows", i, "name"], value));
        data[i] = { ...data[i], name: value };
      } else if (type === "insert") {
        const i = name === "feed" ? 0 : name === "catalog" ? n : index;
        const item = row(size + seq);
        commands.push(store.insert("rows", i, item));
        data.splice(i, 0, item);
      } else if (type === "remove") {
        const i = name === "feed" ? n - 1 : index;
        commands.push(store.remove(["rows", i]));
        data.splice(i, 1);
      } else {
        const d = 1 + random(random(5) === 0 ? n - 1 : Math.min(25, n - 1));
        const start = random(n - d);
        const [from, to] = random(2) ? [start, start + d] : [start + d, start];
        commands.push(store.move("rows", from, to));
        data.splice(to, 0, data.splice(from, 1)[0]);
      }
      if (commands.length === 200) checkpoint = data.slice();
    }
  }
  return { commands, checkpoint, expected: data };
}

function assertRows(model, expected) {
  const { rows } = model.getState();
  if (
    rows.length !== expected.length ||
    rows.some((r, i) => r.id !== expected[i].id || r.name !== expected[i].name)
  )
    throw Error("Row mismatch");
}

function measure(size, history, name) {
  const keys = Object.keys(variants);
  const samples = Object.fromEntries(keys.map((k) => [k, []]));
  for (let round = 0; round < 15; round++) {
    const { commands, checkpoint, expected } = scenario(
      size,
      name,
      9701 + round,
    );
    const models = keys.map((key) =>
      variants[key](
        { rows: Array.from({ length: size }, (_, i) => row(i)) },
        history,
      ),
    );
    self.gc();
    self.gc();
    for (let k = 0; k < keys.length; k++) {
      const j = (round + k) % keys.length;
      const model = models[j],
        key = keys[j];
      const start = performance.now();
      for (const op of commands) model.handle(op);
      const us = ((performance.now() - start) * 1000) / commands.length;
      if (round >= 3) samples[key].push(us);
      assertRows(model, expected);
      if (model.history.length !== history) throw Error("History size " + key);
    }
    if (history)
      for (const [j, model] of models.entries()) {
        if (keys[j] === "current") model.handle(store.undo(history));
        else for (let i = 0; i < history; i++) model.undo();
        if (model.history.length) throw Error("History after undo");
        assertRows(model, checkpoint);
      }
  }
  const times = {};
  for (const [key, values] of Object.entries(samples)) {
    values.sort((a, b) => a - b);
    times[key] = [values[3], (values[5] + values[6]) / 2, values[8]].map(
      (x) => +x.toFixed(3),
    );
  }
  return { name, per20: workloads[name], times };
}

self.onmessage = ({ data: [size, history] }) => {
  self.postMessage(
    Object.keys(workloads).map((name) => measure(size, history, name)),
  );
};
