import { storeEffector as store } from "@pavlus/client/plugins/store";
import { originalStore, hybridCopyAt, burstPolicy } from "./mutable-list.js";
import { mount, verify as verifyList } from "./mutable-browser.js";

const move = (a, b) => store.move("rows", a, b);
const modes = { inPlace: () => Infinity, copy: () => 1 };

function compare(actions, commands) {
  const keys = Object.keys(actions);
  const samples = Object.fromEntries(keys.map((k) => [k, []]));
  for (let round = 0; round < 19; round++) {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[(round + k) % keys.length];
      const run = actions[key];
      const start = performance.now();
      for (const command of commands) run(command);
      const time = ((performance.now() - start) * 1000) / commands.length;
      if (round >= 4) samples[key].push(time);
    }
  }
  return Object.fromEntries(
    keys.map((k) => {
      const sorted = samples[k].sort((a, b) => a - b);
      return [k, [sorted[3], sorted[7], sorted[11]].map((x) => +x.toFixed(3))];
    }),
  );
}

export function sweep([size, history]) {
  const results = [];
  const actions = {};
  const models = [];
  for (const [key, policy] of Object.entries({
    ...modes,
    burst: burstPolicy(),
  })) {
    const rows = Array.from({ length: size }, (_, id) => ({
      id,
      name: "Row " + id,
    }));
    const model = originalStore({ rows }, history, policy);
    models.push(model);
    actions[key] = model.handle;
  }
  // Start with long-lived lists. No forced collections during timings.
  window.gc();
  window.gc();
  const distances = new Set([
    1,
    ...[
      0.01, 0.05, 0.1, 0.125, 0.15, 0.175, 0.2, 0.225, 0.25, 0.3, 0.4, 0.5,
      0.75, 1,
    ].map((f) => Math.round((size - 1) * f)),
  ]);
  for (const distance of distances) {
    const start = Math.floor((size - 1 - distance) / 2);
    const end = start + distance;
    const pair = [move(start, end), move(end, start)];
    const commands = Array.from(
      { length: 2 * Math.min(2048, Math.max(128, Math.ceil(1800000 / size))) },
      (_, i) => pair[i % 2],
    );
    results.push({ distance, ...compare(actions, commands) });
    for (const m of models)
      if (m.getState().rows.some((r, i) => r.id !== i))
        throw Error("Round trip failed");
  }
  return results;
}

export function verify() {
  verifyList();
  verifyMoves(hybridCopyAt, 1);
  verifyMoves(burstPolicy(), 32);
}

function verifyMoves(policy, interval) {
  let longMoves = 0;
  const size = 300;
  const { model, list, commit, paint, dispose } = mount(
    size,
    "mutable",
    1000,
    false,
    policy,
  );
  const state = model.getState();
  const original = [...list.children];
  const order = original.slice();
  function check() {
    if (
      model.getState() !== state ||
      list.children.length !== size ||
      order.some(
        (node, i) =>
          list.children[i] !== node || original[state.rows[i].id] !== node,
      )
    )
      throw Error("Row identity or state mismatch");
  }
  for (const [a, b] of [
    [7, 66],
    [66, 6],
    [298, 0],
    [0, 299],
    [100, 99],
    [150, 210],
    [210, 151],
    ...Array.from({ length: 64 }, (_, i) => [i, 299 - i]),
  ]) {
    const previous = state.rows;
    commit([move(a, b)]);
    const shouldCopy = Math.abs(a - b) >= 60 && longMoves++ % interval === 0;
    if ((state.rows !== previous) !== shouldCopy) throw Error("Threshold");
    order.splice(b, 0, order.splice(a, 1)[0]);
    check();
  }
  while (model.history.length) {
    const op = model.undo();
    order.splice(op.to, 0, order.splice(op.from, 1)[0]);
    paint([op]);
    check();
  }
  if (order.some((node, i) => node !== original[i])) throw Error("Undo failed");
  dispose();
}

export function validate([size, storeOnly, workload]) {
  const variants = {
    current: null,
    ...modes,
    hybrid: hybridCopyAt,
    burst: burstPolicy(),
  };
  const apps = {};
  const actions = {};
  for (const [key, policy] of Object.entries(variants)) {
    const app = mount(
      size,
      policy ? "mutable" : "diff",
      1000,
      storeOnly,
      policy,
    );
    apps[key] = app;
    actions[key] = app.commit;
  }
  let seed = 547;
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const commands = [];
  let copies = 0;
  for (let i = 0; i < 256; i++) {
    const local =
      workload === "local" || (workload === "mixed" && i % 10 !== 0);
    const d = 1 + random(local ? Math.max(1, Math.floor(size / 20)) : size - 1);
    const start = random(size - d);
    if (d >= hybridCopyAt(size)) copies++;
    commands.push([move(start, start + d)], [move(start + d, start)]);
  }
  window.gc();
  window.gc();
  const timings = compare(actions, commands);
  for (const app of Object.values(apps)) {
    const rows = app.model.getState().rows;
    if (
      rows.length !== size ||
      rows.some((r, i) => r.id !== i) ||
      app.list.innerHTML !== apps.current.list.innerHTML
    )
      throw Error("Validation mismatch");
    app.dispose();
  }
  return { size, storeOnly, workload, copyFraction: copies / 256, ...timings };
}
