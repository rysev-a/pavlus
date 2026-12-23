// Runs in a dedicated worker. No templates, DOM, engine or paint hints.
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";

function splice(rows, op, item) {
  if (op.type === "insert") rows.splice(op.index, 0, item);
  else if (op.type === "remove") rows.splice(op.path[1], 1);
  else rows.splice(op.to, 0, rows.splice(op.from, 1)[0]);
  return rows;
}

function shiftRange(rows, op, item) {
  if (op.type === "insert") {
    rows.push(item);
    rows.copyWithin(op.index + 1, op.index, rows.length - 1);
    rows[op.index] = item;
  } else if (op.type === "remove") {
    rows.copyWithin(op.path[1], op.path[1] + 1);
    rows.pop();
  } else {
    const { from, to } = op;
    const value = rows[from];
    if (from < to) rows.copyWithin(from, from + 1, to + 1);
    else rows.copyWithin(to + 1, to, from);
    rows[to] = value;
  }
  return rows;
}

function ends(rows, op, item) {
  if (op.type === "insert" && op.index === 0) rows.unshift(item);
  else if (op.type === "insert" && op.index === rows.length) rows.push(item);
  else if (op.type === "remove" && op.path[1] === 0) rows.shift();
  else if (op.type === "remove" && op.path[1] === rows.length - 1) rows.pop();
  else if (op.type === "move" && op.from === 0 && op.to === rows.length - 1)
    rows.push(rows.shift());
  else if (op.type === "move" && op.to === 0 && op.from === rows.length - 1)
    rows.unshift(rows.pop());
  else throw Error("Not an endpoint");
  return rows;
}

function copy(rows, op, item) {
  if (op.type === "insert") return rows.toSpliced(op.index, 0, item);
  if (op.type === "remove") return rows.toSpliced(op.path[1], 1);
  return shiftRange(rows.slice(), op);
}

function longShift(rows, op) {
  const distance =
    op.type === "move"
      ? Math.abs(op.from - op.to)
      : op.type === "insert"
        ? rows.length - op.index
        : rows.length - 1 - op.path[1];
  return distance >= Math.max(40, rows.length / 5);
}

function burst() {
  let eligible = 0;
  return (rows, op, item) =>
    longShift(rows, op) && eligible++ % 32 === 0
      ? copy(rows, op, item)
      : shiftRange(rows, op, item);
}

function hybrid(rows, op, item) {
  return longShift(rows, op)
    ? copy(rows, op, item)
    : shiftRange(rows, op, item);
}

// Same journal, input ownership and validation for all experimental kernels.
// Only the write implementation varies. Move is always one history entry.
function model(rows, write, maxHistory) {
  if (!write) return createStorePlugin({ rows }, { maxHistory });
  if (write === burst) write = burst();
  const state = { rows };
  const history = [];
  function apply(op, record = maxHistory > 0) {
    const { rows } = state;
    const { type, index, from, to } = op;
    let inverse;
    let item;
    if (type === "insert") {
      if (!Number.isInteger(index) || index < 0 || index > rows.length) return;
      item = { ...op.value };
      if (record) inverse = store.remove(["rows", index]);
    } else if (type === "remove") {
      const i = op.path[1];
      if (!Number.isInteger(i) || i < 0 || i >= rows.length) return;
      if (record) inverse = store.insert("rows", i, rows[i]);
    } else if (type === "move") {
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= rows.length ||
        to >= rows.length ||
        from === to
      )
        return;
      if (record) inverse = store.move("rows", to, from);
    } else throw Error("Unknown write");
    state.rows = write(rows, op, item);
    if (record) {
      history.push({
        timestamp: Date.now(),
        effect: op,
        restoreEffect: inverse,
      });
      if (history.length > maxHistory) history.shift();
    }
  }
  return {
    getState: () => state,
    handle: (op) => apply(op),
    history,
    undo() {
      if (history.length) apply(history.pop().restoreEffect, false);
    },
  };
}

const kernels = { current: null, splice, shiftRange, copy, hybrid, burst };
const row = (id) => ({ id, name: "Row " + id });
function verify() {
  const initial = Array.from({ length: 11 }, (_, i) => row(i));
  for (const write of [splice, shiftRange, copy, hybrid, burst, ends]) {
    const m = model(initial.slice(), write, 1000);
    const expected = initial.slice();
    function send(op) {
      m.handle(op);
      splice(expected, op, op.value);
      if (JSON.stringify(expected) !== JSON.stringify(m.getState().rows))
        throw Error("Write mismatch");
    }
    for (let i = 0; i < 11; i++) {
      if (write === ends && i !== 0 && i !== 10) continue;
      for (let j = 0; j < 11; j++)
        if (i !== j && (write !== ends || j === 0 || j === 10))
          send(store.move("rows", i, j));
      send(store.remove(["rows", i]));
      send(store.insert("rows", i, row(100 + i)));
    }
    while (m.history.length) m.undo();
    if (JSON.stringify(initial) !== JSON.stringify(m.getState().rows))
      throw Error("Undo mismatch");
  }
}

function cases(n) {
  const cases = [];
  for (const type of ["insert", "remove"])
    for (const f of [0, 0.25, 0.5, 0.75, 0.9, 0.99, 1]) {
      cases.push({
        type,
        position: f,
        edge: f === 0 || f === 1,
        command: (length, i) => {
          if (type === "insert")
            return store.insert("rows", Math.round(f * length), row(n + i));
          return store.remove(["rows", Math.round(f * (length - 1))]);
        },
      });
    }
  for (const d of [1, n / 10, n / 2, n - 1]) {
    for (const f of d === n - 1 ? [0] : [0, 0.5, 1]) {
      const a = Math.floor((n - 1 - d) * f);
      const b = a + d;
      for (const [from, to] of [
        [a, b],
        [b, a],
      ])
        cases.push({
          type: "move",
          from,
          to,
          edge: d === n - 1,
          command: () => store.move("rows", from, to),
        });
    }
  }
  return cases;
}

function measure(size, history, { edge, command, ...info }) {
  const steps = size === 1000 ? 32 : size === 10000 ? 64 : 32;
  const count = size === 1000 ? 16 : size === 10000 ? 4 : 2;
  const commands = Array.from({ length: steps }, (_, i) =>
    command(
      size + (info.type === "insert" ? i : info.type === "remove" ? -i : 0),
      i,
    ),
  );
  const initial = Array.from({ length: size }, (_, i) => row(i));
  const expected = initial.slice();
  for (const op of commands) splice(expected, op, op.value);
  const variants = Object.entries(edge ? { ...kernels, ends } : kernels);
  const samples = Object.fromEntries(variants.map(([k]) => [k, []]));
  // Each store is consumed once. Allocate all starts before collection so
  // in-place kernels see equally long-lived arrays with the same capacity.
  const rounds = 15;
  const prepared = Array.from({ length: rounds }, () =>
    variants.map(([, write]) =>
      Array.from({ length: count }, () =>
        model(initial.slice(), write, history),
      ),
    ),
  );
  self.gc();
  self.gc();
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < variants.length; k++) {
      const j = (r + k) % variants.length;
      const models = prepared[r][j];
      const start = performance.now();
      for (const m of models) for (const op of commands) m.handle(op);
      const elapsed = ((performance.now() - start) * 1000) / (count * steps);
      if (r >= 3) samples[variants[j][0]].push(elapsed);
      for (const m of models) {
        const rows = m.getState().rows;
        if (
          rows.length !== expected.length ||
          rows.some((x, i) => x.id !== expected[i].id) ||
          m.history.length !== (history ? steps : 0)
        )
          throw Error("Wrong result " + variants[j][0]);
      }
      prepared[r][j] = null;
    }
  }
  const times = {};
  for (const [key, values] of Object.entries(samples)) {
    values.sort((a, b) => a - b);
    times[key] = [values[3], (values[5] + values[6]) / 2, values[8]].map(
      (x) => +x.toFixed(3),
    );
  }
  return { ...info, times };
}

self.onmessage = ({ data: [size, history] }) => {
  verify();
  self.postMessage(cases(size).map((c) => measure(size, history, c)));
};
