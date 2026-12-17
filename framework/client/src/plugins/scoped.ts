import type { PluginContext } from "../core/types.ts";

/** One bucket per lifetime. Remove the abort listener when its last entry ends. */
export function scopedResources<T>(dispose: (value: T) => void) {
  type Key = AbortSignal | undefined;
  const buckets = new Map<Key, { items: Map<string, T>; clear: () => void }>();

  function bucket(signal: Key) {
    const current = buckets.get(signal);
    if (current) return current;
    const items = new Map<string, T>();
    const clear = () => {
      signal?.removeEventListener("abort", clear);
      buckets.delete(signal);
      const values = [...items.values()];
      items.clear();
      for (const value of values) dispose(value);
    };
    signal?.addEventListener("abort", clear, { once: true });
    const result = { items, clear };
    buckets.set(signal, result);
    return result;
  }

  function remove(ctx: PluginContext<any>, id: string) {
    const entry = buckets.get(ctx.signal);
    if (!entry || !entry.items.has(id)) return;
    const value = entry.items.get(id)!;
    entry.items.delete(id);
    if (!entry.items.size) entry.clear();
    dispose(value);
  }

  return {
    get(ctx: PluginContext<any>, id: string) {
      return buckets.get(ctx.signal)?.items.get(id);
    },
    set(ctx: PluginContext<any>, id: string, value: T) {
      remove(ctx, id);
      if (ctx.signal?.aborted) dispose(value);
      else bucket(ctx.signal).items.set(id, value);
    },
    remove,
    clear(ctx: PluginContext<any>) {
      buckets.get(ctx.signal)?.clear();
    },
    get empty() {
      return buckets.size === 0;
    },
    *values() {
      for (const { items } of buckets.values()) yield* items.values();
    },
    ids() {
      return [...buckets.values()].flatMap(({ items }) => [...items.keys()]);
    },
    dispose() {
      for (const entry of [...buckets.values()]) entry.clear();
    },
  };
}
