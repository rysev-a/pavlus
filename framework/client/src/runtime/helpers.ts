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

/** What `diffKeyedList` asks the compiled template to do. */
export interface KeyedListOps {
  /** The item is gone: remove its range. */
  remove(key: string): void;
  /** A new item at `index` of the next list: render it before `beforeId`. */
  insert(index: number, beforeId: string): void;
  /** The item exists but is in the wrong place: move its range before `beforeId`. */
  move(key: string, beforeId: string): void;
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
): void {
  const prevIndex = indexKeys(prevKeys, line);
  // Equal order also proves uniqueness on the next side. Binding guards
  // still need to see edits and changes to state outside the loop.
  if (sameValues(prevKeys, nextKeys)) {
    for (let i = 0; i < nextKeys.length; i++) ops.common(i, i);
    return;
  }
  const nextIndex = indexKeys(nextKeys, line);
  for (const key of prevKeys) {
    if (!nextIndex.has(key)) ops.remove(key);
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
    if (oldIndices[i] < 0) ops.insert(i, before);
    else ops.move(nextKeys[i], before);
  }

  // A stationary row can have new content. A moved row can still be the
  // same object. The compiled binding guards decide which values to read.
  oldIndices.forEach((old, i) => {
    if (old >= 0) ops.common(old, i);
  });
}

export { childEnv, resolveOutlet } from "../routing/mod.ts";
