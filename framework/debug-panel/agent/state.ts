import type { HandlerVisit, ObserveHandler } from "@pavlus/client";

// Keep segments separate across the wire, including keys containing dots.
// Previews are scalars or summaries. Never retain a live application object.
export type Read = { path: string[]; value: string };
export type Change = { path: string[]; before: string; after: string };
export type Observations<T> = { rows: T[]; limited?: boolean };
// A handler may receive a computed object rather than a slice of the store.
// Only report a base when the parent handed down an actual tracked proxy.
export type StateReads = Observations<Read> & { base?: string[] };

const limit = 100;
const depth = 24;
const absent = Symbol("absent");
const present = Symbol("present");
const keys = Symbol("keys");
const accessor = Symbol("accessor");
function preview(v: unknown): string {
  if (v === absent) return "(missing)";
  if (v === present) return "(present)";
  if (v === keys) return "(keys)";
  if (v === accessor) return "(accessor)";
  if (typeof v === "string")
    return JSON.stringify(v.length > 180 ? v.slice(0, 180) + "…" : v);
  if (typeof v === "function") return "ƒ";
  if (Array.isArray(v)) return "Array(" + v.length + ")";
  if (typeof v === "object" && v !== null) return "{…}";
  if (Object.is(v, -0)) return "-0";
  return String(v);
}

function plain(v: unknown): v is object {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return (
    proto === Object.prototype || proto === null || proto === Array.prototype
  );
}

// One tracker per agent. Each component gets its own view of its local state.
// Stop collecting before cloning, bubbling, executing recipes or invoking plugins.
export function createStateTracker() {
  const reads = new WeakMap<HandlerVisit, StateReads>();
  const locations = new WeakMap<object, string[]>();
  const originals = new WeakMap<object, object>();
  const raw = (v: unknown) =>
    v && typeof v === "object" ? (originals.get(v) ?? v) : v;

  // Effects can return an unchanged branch of state, nested in a payload.
  // Restore those references, copying only containers along the way. Do not
  // invoke getters, mutate user effects or strip symbol-based scope metadata.
  function unwrap<T>(value: T, seen = new WeakMap<object, object>()): T {
    if (!value || typeof value !== "object") return value;
    const target = originals.get(value) ?? seen.get(value);
    if (target) return target as T;
    if (!plain(value)) return value;
    seen.set(value, value);
    let copy: PropertyDescriptorMap | undefined;
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (!field || !("value" in field)) continue;
      const clean = unwrap(field.value, seen);
      if (Object.is(clean, field.value)) continue;
      copy ??= Object.getOwnPropertyDescriptors(value);
      copy[key].value = clean;
    }
    if (!copy) return value;
    const clean = Object.defineProperties(
      Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value)),
      copy,
    );
    seen.set(value, clean);
    return clean;
  }

  const observeHandler: ObserveHandler = (visit) => {
    const base = visit.path ? locations.get(visit.state as object) : [];
    const report: StateReads = { rows: [], ...(base && { base }) };
    reads.set(visit, report);
    const proxies = new WeakMap<object, object>();
    const paths = new Map<string, Read>();
    let active = true;
    function record(path: string[], value: unknown) {
      const key = JSON.stringify(path);
      const previous = paths.get(key);
      if (previous) {
        // Array methods check for a hole before retrieving an item.
        if (previous.value === "(present)") previous.value = preview(value);
        return;
      }
      if (paths.size >= limit) {
        report.limited = true;
        return;
      }
      const row = { path, value: preview(value) };
      paths.set(key, row);
      report.rows.push(row);
    }
    function wrap(value: unknown, path: string[]): unknown {
      const obj = raw(value);
      if (!plain(obj)) return obj;
      const prior = proxies.get(obj);
      if (prior) return prior;
      if (path.length >= depth) {
        report.limited = true;
        return obj;
      }
      const proxy = new Proxy(obj, {
        get(target, key, receiver) {
          const v = Reflect.get(target, key, receiver);
          if (!active || typeof key !== "string") return v;
          const field = Object.getOwnPropertyDescriptor(target, key);
          if (!field && key in target) return v; // e.g. Array.prototype.map
          const next = [...path, key];
          record(next, field ? v : absent);
          // A proxy must return the exact value of a frozen data property.
          if (field && !field.configurable && field.writable === false) {
            if (plain(v)) report.limited = true;
            return v;
          }
          return wrap(v, next);
        },
        has(target, key) {
          const found = Reflect.has(target, key);
          if (active && typeof key === "string")
            record([...path, key], found ? present : absent);
          return found;
        },
        ownKeys(target) {
          if (active) record(path, keys);
          return Reflect.ownKeys(target);
        },
      });
      proxies.set(obj, proxy);
      originals.set(proxy, obj);
      if (base) locations.set(proxy, base.concat(path));
      return proxy;
    }
    visit.state = raw(visit.state);
    if (!plain(visit.state) && visit.state != null) report.limited = true;
    return {
      state: wrap(visit.state, []),
      finish(effects) {
        active = false;
        return unwrap(effects);
      },
    };
  };
  return { observeHandler, reads, epoch: 0 };
}

// Compare adjacent immutable snapshots, not intended store operations. Equal
// branches cost one identity check. Cap wide scans, depth, cycles and output.
export function changes(before: unknown, after: unknown): Observations<Change> {
  const result: Observations<Change> = { rows: [] };
  let budget = 50_000;
  function field(obj: object, key: string) {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    return !d ? absent : "value" in d ? d.value : accessor;
  }
  function visit(a: unknown, b: unknown, path: string[]) {
    if (Object.is(a, b)) return;
    if (result.rows.length >= limit || path.length >= depth) {
      result.limited = true;
      return;
    }
    // Include the contents of a newly inserted or removed branch, even if the
    // other snapshot has no corresponding object.
    const oldBranch = plain(a),
      newBranch = plain(b);
    if (oldBranch !== newBranch) {
      const branch = (newBranch ? b : a) as object;
      const start = result.rows.length;
      // A lazy slice can start as null. Keep the parent transition as well
      // as the individual fields that become available to later handlers.
      if (a !== absent && b !== absent)
        result.rows.push({ path, before: preview(a), after: preview(b) });
      for (const key in branch) {
        if (--budget < 0) result.limited = true;
        if (result.limited) return;
        if (!Object.hasOwn(branch, key)) continue;
        const value = field(branch, key);
        visit(oldBranch ? value : absent, newBranch ? value : absent, [
          ...path,
          key,
        ]);
      }
      if (result.rows.length !== start || result.limited) return;
    }
    if (oldBranch && newBranch && Array.isArray(a) === Array.isArray(b)) {
      const start = result.rows.length;
      for (const obj of [a, b]) {
        for (const key in obj) {
          if (--budget < 0) result.limited = true;
          if (result.limited) return;
          if (!Object.hasOwn(obj, key) || (obj === b && Object.hasOwn(a, key)))
            continue;
          visit(field(a, key), field(b, key), [...path, key]);
        }
      }
      if (Array.isArray(a) && Array.isArray(b))
        visit(a.length, b.length, [...path, "length"]);
      if (result.rows.length !== start || result.limited) return;
    }
    result.rows.push({ path, before: preview(a), after: preview(b) });
  }
  try {
    visit(before, after, []);
  } catch {
    result.limited = true;
  }
  return result;
}
