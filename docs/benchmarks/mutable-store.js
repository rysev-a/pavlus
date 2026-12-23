import { storeEffector as store } from "@pavlus/client/plugins/store";

// Only rows with unique numeric ids and string names. Copy inserted rows
// so later edits cannot mutate a command or an undo entry.
export function mutableStore(state, maxHistory = 1000, copyAt = burstPolicy()) {
  return createListStore(state, maxHistory, copyAt, true);
}

// Preserve the original benchmark as a control.
export function originalStore(
  state,
  maxHistory = 1000,
  copyAt = () => Infinity,
) {
  return createListStore(state, maxHistory, copyAt, false);
}

function createListStore(state, maxHistory, copyAt, adaptive) {
  let rows = state.rows;
  const history = [];
  const valid = (i) => Number.isInteger(i) && i >= 0 && i < rows.length;
  function apply(effect, record = maxHistory > 0) {
    const { type, path, value, index, from, to } = effect;
    let inverse;
    let operation = effect;
    if (type === "set" && path[0] === "rows" && path[2] === "name") {
      const row = rows[path[1]];
      if (!row || row.name === value) return;
      if (record) inverse = store.set(path, row.name);
      row.name = value;
    } else if (type === "insert" && path === "rows") {
      if (!valid(index) && index !== rows.length) return;
      if (record) inverse = store.remove(["rows", index]);
      const item = { ...value };
      if (!adaptive) rows.splice(index, 0, item);
      else if (index === rows.length) rows.push(item);
      else if (index === 0) rows.unshift(item);
      else {
        rows.push(item);
        rows.copyWithin(index + 1, index, rows.length - 1);
        rows[index] = item;
      }
    } else if (type === "remove" && path[0] === "rows") {
      const i = path[1];
      if (!valid(i)) return;
      const old = rows[i];
      const distance = rows.length - 1 - i;
      if (!adaptive) rows.splice(i, 1);
      else if (distance === 0) rows.pop();
      else if (i === 0) rows.shift();
      else if (distance >= copyAt(rows.length, distance)) {
        rows = rows.toSpliced(i, 1);
        state.rows = rows;
      } else {
        rows.copyWithin(i, i + 1);
        rows.pop();
      }
      if (record) inverse = store.insert("rows", i, old);
      operation = { ...effect, removedId: old.id };
    } else if (type === "move" && path === "rows") {
      if (!valid(from) || !valid(to) || from === to) return;
      if (record) inverse = store.move("rows", to, from);
      const distance = Math.abs(to - from);
      if (distance >= copyAt(rows.length, distance)) {
        rows = rows.slice();
        state.rows = rows;
      }
      const moving = rows[from];
      if (from < to) rows.copyWithin(from, from + 1, to + 1);
      else rows.copyWithin(to + 1, to, from);
      rows[to] = moving;
    } else throw Error("Unsupported list write");
    if (record) {
      history.push({ timestamp: Date.now(), effect, restoreEffect: inverse });
      if (history.length > maxHistory) history.shift();
    }
    return operation;
  }
  return {
    history,
    getState: () => state,
    handle: (effect) => apply(effect),
    undo() {
      if (history.length) return apply(history.pop().restoreEffect, false);
    },
  };
}

// Experimental Chromium policy. Recompute after inserts and removals.
export const hybridCopyAt = (length) => Math.max(40, Math.ceil(length / 5));

// During a burst, reuse a fresh array across long moves and internal removals.
export function burstPolicy(interval = 32) {
  let remaining = 0;
  return (length, distance) => {
    const threshold = hybridCopyAt(length);
    if (distance < threshold) return Infinity;
    if (remaining > 0) {
      remaining--;
      return Infinity;
    }
    remaining = interval - 1;
    return threshold;
  };
}
