import { stationaryRows } from "../../../../framework/client/src/runtime/list-order.ts";
import type { Note, Order, Place, PlaceView } from "./position.ts";

/** A fragment adds no parent node. Its first index shares the parent's axis. */
export function appendAt(out: Order[], start: Place, local: Order[]): void {
  const offset = start[start.length - 1];
  const parent = start.slice(0, -1);
  const place = ([first, ...rest]: Place) => [
    ...parent,
    offset + first,
    ...rest,
  ];
  for (const patch of local) {
    const at = place(patch.at);
    out.push(
      patch.op === "move"
        ? { ...patch, from: place(patch.from), at }
        : { ...patch, at },
    );
  }
}

type Fields = Record<string, unknown>;
type Project = (state: unknown) => Fields;
type Key = string | number;

function unchanged(a: Fields, b: Fields): boolean {
  const fields = Object.keys(a);
  return (
    fields.length === Object.keys(b).length &&
    fields.every((k) => Object.hasOwn(b, k) && a[k] === b[k])
  );
}

export function embedded(
  child: PlaceView,
  props: Project,
  key?: (state: unknown) => Key,
): PlaceView {
  return {
    render: (state) => child.render(props(state)),
    size: (state) => child.size(props(state)),
    diff(prev, next) {
      const a = props(prev);
      const b = props(next);
      if (key && key(prev) !== key(next)) {
        const patches: Order[] = [];
        const count = child.size(a);
        const nodes = child.render(b);
        if (count) patches.push({ op: "remove", at: [0], count });
        if (nodes.length) patches.push({ op: "insert", at: [0], nodes });
        return patches;
      }
      return unchanged(a, b) ? [] : child.diff(a, b);
    },
  };
}

/**
 * Prefix sums of live node counts, indexed by old row. Only a reorder needs
 * this temporary Fenwick tree. Each lookup or change takes O(log n).
 */
function positions(widths: number[]) {
  const tree = new Int32Array(widths.length + 1);
  function add(slot: number, by: number) {
    for (let i = slot + 1; i < tree.length; i += i & -i) tree[i] += by;
  }
  function before(slot: number) {
    let count = 0;
    for (let i = slot; i > 0; i -= i & -i) count += tree[i];
    return count;
  }
  // Build once in linear time. Each partial sum contributes to one parent.
  for (let i = 1; i < tree.length; i++) {
    tree[i] += widths[i - 1];
    const parent = i + (i & -i);
    if (parent < tree.length) tree[parent] += tree[i];
  }
  return { add, before };
}

/** Move existing ranges from right to left, before touching their contents. */
function reorder(out: Order[], widths: number[], order: Int32Array) {
  const keep = stationaryRows(order);
  if (!keep) return;
  const live = positions(widths);
  let anchor = widths.length;
  for (let i = order.length - 1; i >= 0; i--) {
    const old = order[i];
    if (old < 0) continue;
    if (keep[i]) {
      anchor = old;
      continue;
    }
    const count = widths[old];
    const from = live.before(old);
    live.add(old, -count);
    const at = live.before(anchor);
    if (from !== at) out.push({ op: "move", from: [from], at: [at], count });
    // Group moved nodes with the next stationary row. Each earlier move
    // prepends to that group. The last slot represents the end of the list.
    live.add(anchor, count);
  }
}

type Loop = {
  items(state: unknown): unknown[];
  scope(state: unknown, item: unknown, index: number): Fields;
  key(scope: Fields): Key;
};

/** Keys live only in these snapshots. All output addresses are child indices. */
export function keyed(loop: Loop, row: PlaceView): PlaceView {
  function snapshot(state: unknown) {
    const byKey = new Map<Key, number>();
    const rows = loop.items(state).map((item, index) => {
      const data = loop.scope(state, item, index);
      const key = loop.key(data);
      if (typeof key !== "string" && !Number.isFinite(key))
        throw new Error("A for key must be a string or finite number");
      if (byKey.has(key)) throw new Error(`Duplicate for key: ${key}`);
      byKey.set(key, index);
      return { data, key };
    });
    return { rows, byKey };
  }

  return {
    render(state) {
      return snapshot(state).rows.flatMap(({ data }) => row.render(data));
    },
    size(state) {
      return loop
        .items(state)
        .reduce<number>(
          (sum, item, i) => sum + row.size(loop.scope(state, item, i)),
          0,
        );
    },
    diff(prev, next) {
      const old = snapshot(prev);
      const fresh = snapshot(next);
      const patches: Order[] = [];
      const widths = old.rows.map(({ data }) => row.size(data));
      const matches = fresh.rows.map(({ key, data }) => {
        const i = old.byKey.get(key);
        if (i === undefined) return { data };
        const same = unchanged(old.rows[i].data, data);
        return { i, data, same, width: same ? widths[i] : row.size(data) };
      });

      // Remove missing and newly empty ranges before choosing moves. An
      // invisible survivor should never force its neighbor to move around it.
      let end = widths.reduce((a, b) => a + b, 0);
      for (let i = widths.length - 1; i >= 0; i--) {
        const count = widths[i];
        end -= count;
        const j = fresh.byKey.get(old.rows[i].key);
        if (count && (j === undefined || !matches[j].width)) {
          patches.push({ op: "remove", at: [end], count });
          widths[i] = 0;
        }
      }

      // An empty row still has a key, but has nothing to move.
      const indices = Int32Array.from(matches, ({ i }) =>
        i === undefined || !widths[i] ? -1 : i,
      );
      reorder(patches, widths, indices);

      // Everything left of start has its new width. The current row still
      // has its old contents, even if it just moved.
      let start = 0;
      for (const { i, data, width, same } of matches) {
        if (i === undefined) {
          const nodes: Note[] = row.render(data);
          if (nodes.length) patches.push({ op: "insert", at: [start], nodes });
          start += nodes.length;
        } else if (width) {
          if (!same)
            appendAt(patches, [start], row.diff(old.rows[i].data, data));
          start += width;
        }
      }
      return patches;
    },
  };
}
