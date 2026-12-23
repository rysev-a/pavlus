import type { Change } from "../agent/state.ts";
import type { Recording, Step } from "./recording.ts";

export type WriteTarget = { uid: string; path: string[] };
type Write = {
  step: Step;
  uid: string;
  order: number;
  change: Change;
};
type Field = {
  children: Map<string, Field>;
  writes: Write[];
  replacements?: Write[];
};
const field = (): Field => ({ children: new Map(), writes: [] });

// Build only for development recordings. Use append order, not wall time,
// message IDs or sequence numbers (direct effects have negative numbers).
function build(r: Recording) {
  const root = field();
  const snapshots = new Map<Step, { before: number; after: number }>();
  const gaps: number[] = [];
  let order = 0;
  for (const step of r.steps) {
    const before = order;
    for (const effect of step.effects) {
      const changes = effect.changes;
      if (!changes) continue;
      order++;
      // A capped diff can hide a later write to any unreported field.
      if (changes.limited) gaps.push(order);
      for (const change of changes.rows) {
        const write = { step, uid: effect.uid, order, change };
        let node = root;
        // A read of an object can also trace the latest edit inside it.
        if (node.writes.at(-1)?.order !== order) node.writes.push(write);
        for (const key of change.path) {
          let child = node.children.get(key);
          if (!child) node.children.set(key, (child = field()));
          node = child;
          if (node.writes.at(-1)?.order !== order) node.writes.push(write);
        }
        // Only a path with previously recorded descendants can shadow them.
        if (node.children.size && change.before !== change.after)
          (node.replacements ??= []).push(write);
      }
    }
    snapshots.set(step, { before, after: order });
  }
  return { root, snapshots, gaps, order };
}

const cache = new WeakMap<Recording, ReturnType<typeof build>>();
function index(r: Recording) {
  let result = cache.get(r);
  if (!result) {
    result = build(r);
    cache.set(r, result);
  }
  return result;
}

function lastAt(writes: Write[], order: number) {
  let lo = 0,
    hi = writes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (writes[mid].order <= order) lo = mid + 1;
    else hi = mid;
  }
  return writes[lo - 1];
}

/** No step means the live store. A handler reads before its own effects. */
export function writerAt(
  r: Recording,
  step?: Step,
  when: "before" | "after" = "before",
) {
  const epoch = step ? step.stateEpoch : r.info.stateEpoch;
  if (epoch === undefined) return;
  const { root, snapshots, gaps, order } = index(r);
  const end = step ? snapshots.get(step)?.[when] : order;
  if (end === undefined) return;
  const gap = gaps.findLast((n) => n <= end) ?? 0;
  return (path: string[]) => {
    let node = root;
    let floor = gap;
    for (const key of path) {
      // A replacement such as object → null may have only a parent diff.
      if (node.replacements)
        floor = Math.max(floor, lastAt(node.replacements, end)?.order ?? 0);
      const child = node.children.get(key);
      if (!child) return;
      node = child;
    }
    const write = lastAt(node.writes, end);
    if (write && write.order >= floor && write.step.stateEpoch === epoch)
      return write;
  };
}

export function writeHistory(r: Recording, path: string[]) {
  // Older development recordings can still link an explicitly selected
  // change, even when we cannot prove what a handler subsequently read.
  let node = index(r).root;
  for (const key of path) {
    const child = node.children.get(key);
    if (!child) return [];
    node = child;
  }
  return node.writes;
}

export const writeLabel = (step: Step) =>
  step.direct ? step.message.id : "#" + step.seq + " " + step.message.id;
