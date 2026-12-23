import type { View } from "../runtime/vnode.ts";
import { toHandler, type ComponentLike } from "./handler.ts";
import { storeEffector as store } from "../plugins/store/helpers.ts";
import { viewOf, type ComponentFn } from "./mod.ts";

export type ListMove = { fromKey: string; toKey: string };

/** Consume local reorder messages. The parent still scopes the resulting store write. */
export function withListDrag<
  K extends string,
  S extends Record<K, readonly { id: string | number }[]>,
>(
  list: ComponentLike<S> & { view?: View },
  path: K,
  {
    message = "reorder",
    onSuccess = "paint",
  }: { message?: string; onSuccess?: string } = {},
) {
  const dispatch = toHandler(list);
  const wrapped: ComponentFn<S> = (m, state) => {
    if (m.id !== message) return dispatch(m, state);
    const move = m.payload as Partial<ListMove> | undefined;
    if (
      typeof move?.fromKey !== "string" ||
      typeof move.toKey !== "string" ||
      move.fromKey === move.toKey
    )
      return [];
    // Resolve both positions at drop time, even if a refresh moved the rows.
    const rows = state[path];
    const from = rows.findIndex((row) => String(row.id) === move.fromKey);
    const to = rows.findIndex((row) => String(row.id) === move.toKey);
    return from < 0 || to < 0
      ? []
      : [store.move(path, from, to, { onSuccess })];
  };
  const view = viewOf(list);
  return view ? Object.assign(wrapped, { view }) : wrapped;
}
