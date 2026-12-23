/**
 * Runtime helpers that compiled `.pavlus` templates import. They are written
 * once here instead of being pasted into every compiled template.
 *
 * Application code does not need these; the compiler decides which ones a
 * template uses and imports exactly those.
 *
 * @module
 */

import { stationaryRows } from "./list-order.ts";
import type { View } from "./vnode.ts";

/** Interpolated value as text. `null`, `undefined` and `false` render as nothing. */
export function toText(value: unknown): string {
  return value == null || value === false ? "" : String(value);
}

/**
 * Attribute value. `null` means "no attribute" (for `null`, `undefined` and
 * `false`), `true` renders an empty attribute, anything else is its string.
 */
export function toAttr(value: unknown): string | null {
  if (value == null || value === false) return null;
  return value === true ? "" : String(value);
}

/** Joins class names, skipping empty ones. `null` when nothing is left. */
export function joinClasses(names: unknown[]): string | null {
  const joined = names.filter(Boolean).join(" ");
  return joined === "" ? null : joined;
}

/** Sets an attribute unless its value is `null` (absent). */
export function setAttr(
  attrs: Record<string, string>,
  name: string,
  value: string | null,
): void {
  if (value !== null) attrs[name] = value;
}

/**
 * Event payload equality: identical values, or arrays (several handler
 * arguments) with identical elements.
 */
export function sameValues(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, index) => item === b[index])
  );
}

/**
 * The view behind the value of a dynamic embed (`+{expr}`): a view itself, or
 * a component that has one. `null` for "nothing".
 */
export function asView(value: unknown): View | null {
  if (value == null) return null;
  const view = (value as { view?: View }).view ?? (value as View);
  if (typeof view.render !== "function") {
    throw new Error("pavlus: +{...} needs a view or a component with a view");
  }
  return view;
}

type RowPlan = {
  keys: Record<number, string>;
  edits: number[];
  structure?:
    | { type: "remove"; key: string; index: number }
    | { type: "insert"; index: number; anchor?: string }
    | { type: "move"; from: number; to: number; key: string; anchor?: string };
};

function rowIndex(part: unknown, length: number) {
  if (typeof part !== "string" && typeof part !== "number") return;
  const i = Number(part);
  if (Number.isInteger(i) && i >= 0 && i < length && String(i) === String(part))
    return i;
}

// Edits following a move use final positions, while bindings read both snapshots.
function previousIndex(i: number, move: RowPlan["structure"]) {
  if (move?.type !== "move") return i;
  const { from, to } = move;
  if (i === to) return from;
  if (from < to && i >= from && i < to) return i + 1;
  if (from > to && i > to && i <= from) return i - 1;
  return i;
}

/** Validate hints before emitting patches. A structural write stands alone,
 * except that a move can be followed by edits at final indices. Unknown
 * shapes fall back to reconciliation. Unreported rows must be unchanged. */
export function changedRows<T>(
  changes: readonly import("./vnode.ts").ViewChange[],
  root: string,
  prev: T[],
  next: T[],
  key: (row: T, index: number) => string,
): RowPlan | undefined {
  if (!changes.length) return;
  const plan: RowPlan = { keys: Object.create(null), edits: [] };
  const anchor = (i: number) =>
    i + 1 < next.length ? key(next[i + 1], i + 1) : undefined;
  for (const change of changes) {
    if (!change) return;
    const path =
      typeof change.path === "string" ? change.path.split(".") : change.path;
    if (!Array.isArray(path) || path[0] !== root) return;
    if (change.type === "remove") {
      const i = rowIndex(path[1], prev.length);
      if (
        changes.length !== 1 ||
        path.length !== 2 ||
        i === undefined ||
        prev.length !== next.length + 1
      )
        return;
      plan.structure = { type: "remove", index: i, key: key(prev[i], i) };
      return plan;
    }
    if (change.type === "insert") {
      const i = change.index;
      if (
        changes.length !== 1 ||
        path.length !== 1 ||
        !Number.isInteger(i) ||
        i < 0 ||
        i >= next.length ||
        next.length !== prev.length + 1
      )
        return;
      const id = key(next[i], i);
      // A new key has no prior proof of uniqueness. Retain the normal
      // duplicate-key diagnostic without building two maps or diffing siblings.
      if (prev.some((row, j) => key(row, j) === id)) return;
      plan.keys[i] = id;
      plan.structure = { type: "insert", index: i, anchor: anchor(i) };
      return plan;
    }
    if (prev.length !== next.length) return;
    if (change.type === "move") {
      const { from, to } = change;
      if (
        path.length !== 1 ||
        plan.structure ||
        plan.edits.length ||
        from === to ||
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= prev.length ||
        to >= next.length
      )
        return;
      const id = key(prev[from], from);
      if (id !== key(next[to], to)) return;
      plan.structure = { type: "move", from, to, key: id, anchor: anchor(to) };
      continue;
    }
    if (change.type !== "set" && change.type !== "merge") return;
    const index = rowIndex(path[1], next.length);
    if (index === undefined) return;
    if (plan.keys[index] !== undefined) continue;
    const before = previousIndex(index, plan.structure);
    const id = key(next[index], index);
    if (id !== key(prev[before], before)) return;
    plan.keys[index] = id;
    plan.edits.push(index);
  }
  plan.edits.sort((a, b) => a - b);
  return plan;
}

/** Prefix sums for loops whose rows have a state-dependent number of roots.
 * The final entry is also the position of the loop end. */
export function rowOffsets<T>(
  rows: T[],
  width: (row: T, index: number) => number,
) {
  const starts = [0];
  for (let i = 0; i < rows.length; i++)
    starts.push(starts[i] + width(rows[i], i));
  return starts;
}

/** What `diffKeyedList` asks the compiled template to do. */
export interface KeyedListOps {
  /** Available only when the loop owns the parent. */
  insertRange?(
    first: number,
    limit: number,
    beforeId: string,
    anchorIndex: number,
  ): void;
  clear?(): void;
  /** The item is gone: remove its range. */
  remove(key: string, sourceIndex: number): void;
  /** A new item at `index` of the next list: render it before `beforeId`. */
  insert(index: number, beforeId: string, anchorIndex: number): void;
  /** The item exists but is in the wrong place: move its range before `beforeId`. */
  move(
    key: string,
    beforeId: string,
    sourceIndex: number,
    anchorIndex: number,
  ): void;
  /** The item is on both sides: diff its content. */
  common(prevIndex: number, nextIndex: number): void;
}

/** Render and diff use the same normalized keys and one-based diagnostics. */
export function checkListKey(
  indices: Map<string, number>,
  key: string,
  index: number,
  line?: number,
): void {
  const first = indices.get(key);
  if (first !== undefined) {
    const where = line === undefined ? "" : ` at line ${line}`;
    throw new Error(
      `pavlus: duplicate key ${key}${where} (positions ${first + 1} and ${index + 1})`,
    );
  }
  indices.set(key, index);
}

function indexKeys(keys: string[], line?: number): Map<string, number> {
  const indices = new Map<string, number>();
  for (let i = 0; i < keys.length; i++) checkListKey(indices, keys[i], i, line);
  return indices;
}

/**
 * Validate both lists before emitting any operation. Inserts, deletes and
 * edits alone take linear time. Only reordered survivors need the O(n log n)
 * subsequence search. Space is linear in the two lists.
 */
export function diffKeyedList(
  prevKeys: string[],
  nextKeys: string[],
  itemStartId: (key: string) => string,
  listEndId: string,
  ops: KeyedListOps,
  line?: number,
  plan?: RowPlan | null,
): void {
  if (plan) {
    const action = plan.structure;
    if (action?.type === "remove") ops.remove(action.key, action.index);
    else if (action) {
      const before =
        action.anchor === undefined ? listEndId : itemStartId(action.anchor);
      if (action.type === "insert")
        ops.insert(action.index, before, action.index);
      else
        ops.move(
          action.key,
          before,
          action.from,
          action.to + Number(action.from < action.to),
        );
    }
    for (const index of plan.edits)
      ops.common(previousIndex(index, action), index);
    return;
  }
  if (!prevKeys.length && nextKeys.length && ops.insertRange) {
    indexKeys(nextKeys, line);
    return ops.insertRange(0, nextKeys.length, listEndId, 0);
  }
  const prevIndex = indexKeys(prevKeys, line);
  if (!nextKeys.length && prevKeys.length && ops.clear) return ops.clear();
  // Equal order also proves uniqueness on the next side. Binding guards
  // still need to see edits and changes to state outside the loop.
  if (sameValues(prevKeys, nextKeys)) {
    for (let i = 0; i < nextKeys.length; i++) ops.common(i, i);
    return;
  }
  const nextIndex = indexKeys(nextKeys, line);
  for (const key of prevKeys) {
    if (!nextIndex.has(key)) ops.remove(key, prevIndex.get(key)!);
  }

  const oldIndices = Int32Array.from(
    nextKeys,
    (key) => prevIndex.get(key) ?? -1,
  );
  const keep = stationaryRows(oldIndices);

  // Walk backwards so the following row always exists as an anchor.
  for (let i = nextKeys.length - 1; i >= 0; i--) {
    if (oldIndices[i] >= 0 && (!keep || keep[i])) continue;
    const before =
      i + 1 < nextKeys.length ? itemStartId(nextKeys[i + 1]) : listEndId;
    // -1 points to the preceding insert in this backwards pass.
    const anchorIndex =
      i + 1 < nextKeys.length ? oldIndices[i + 1] : prevKeys.length;
    if (oldIndices[i] >= 0)
      ops.move(nextKeys[i], before, oldIndices[i], anchorIndex);
    else if (ops.insertRange && i > 0 && oldIndices[i - 1] < 0) {
      // Render a contiguous run in document order against a single anchor.
      const limit = i + 1;
      while (i > 0 && oldIndices[i - 1] < 0) i--;
      ops.insertRange(i, limit, before, anchorIndex);
    } else ops.insert(i, before, anchorIndex);
  }

  // A stationary row can have new content. A moved row can still be the
  // same object. The compiled binding guards decide which values to read.
  oldIndices.forEach((old, i) => {
    if (old >= 0) ops.common(old, i);
  });
}

export { childEnv, resolveOutlet } from "../routing/mod.ts";

/** Select compiled bindings from complete store hints. -1 enables all guards. */
export function bindingMask(
  changes: readonly import("./vnode.ts").ViewChange[] | null,
  fields: Record<string, number>,
  previous: unknown,
): number {
  if (
    !changes?.length ||
    !previous ||
    typeof previous !== "object" ||
    Array.isArray(previous)
  )
    return -1;
  let mask = 0;
  for (const change of changes) {
    if (!change) return -1;
    const path = change.path;
    if (
      (change.type === "merge" || change.type === "update") &&
      change.keys?.length &&
      (path === "" || (Array.isArray(path) && !path.length))
    ) {
      for (const key of change.keys) {
        if (key.includes(".") || !Object.hasOwn(fields, key)) return -1;
        mask |= fields[key];
      }
      continue;
    }
    if (change.type !== "set" && change.type !== "merge") return -1;
    let key: string;
    if (typeof path === "string") key = path;
    else if (
      Array.isArray(path) &&
      path.every((k) => typeof k === "string" && !k.includes("."))
    )
      key = path.join(".");
    else return -1;
    if (!Object.hasOwn(fields, key)) return -1;
    // A write traversing a primitive can create an object. That may also
    // change sibling expressions (e.g. a previous string's length).
    let parent: unknown = previous;
    let start = 0;
    for (let dot = key.indexOf("."); dot >= 0; dot = key.indexOf(".", start)) {
      parent = (parent as Record<string, unknown>)[key.slice(start, dot)];
      if (!parent || typeof parent !== "object" || Array.isArray(parent))
        return -1;
      start = dot + 1;
    }
    mask |= fields[key];
  }
  return mask;
}
