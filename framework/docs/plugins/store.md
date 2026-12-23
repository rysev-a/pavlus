# store

Holds the **application state** and its history. Each application call gets
the current snapshot. To run another action after a change, include
`onSuccess` in the write and handle the reply in the application.

```ts
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";

const plugin = createStorePlugin({ user: { name: "Ann" }, todos: [] });
createApp({ app, plugins: { store: plugin } });

plugin.getState(); // the current state
plugin.history; // every recorded change
```

Import `applyChange`, `getIn`, `Path`, `StoreChange`, `StoreEffect` and `UpdateEffect` from
`@pavlus/client/plugins/store`. These helpers and types have moved out of `@pavlus/core`.

## Effectors

```ts
store.set("user.name", "Bob"); // set a value, creating missing parents
store.set("users", list, { onSuccess: "users.changed" });
store.merge("user", { age: 30 }); // shallow-merge into an object
store.remove("user.age"); // remove a value or array element
store.undo(); // revert the last change
store.undo(3, { onSuccess: "paint" }); // one reply for the whole undo
store.restoreTo(timestamp); // revert everything after a time
```

| Effect      | Fields                        | Meaning                                                                                                                             |
| ----------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `set`       | `path`, `value`, `onSuccess?` | Set the value at `path`. A root `path` (`""` or `[]`) replaces the whole state.                                                     |
| `merge`     | `path`, `value`, `onSuccess?` | Shallow-merge `value` into the object at `path` (an absent or non-object target becomes `{}` first).                                |
| `remove`    | `path`, `onSuccess?`          | Remove the value. For an array element the array shrinks (later items shift). Removing something that is not there changes nothing. |
| `update`    | `recipe`, `path?`, `onSuccess?` | Edit a draft of the stored object or array. A changed recipe records one undo entry. |
| `undo`      | `steps?`, `onSuccess?`        | Revert the last `steps` (default 1) recorded changes, newest first.                                                                 |
| `restoreTo` | `timestamp`, `onSuccess?`     | Revert recorded changes while the newest one is later than `timestamp`.                                                             |

A **path** is a dotted string (`"user.name"`, `"todos.0.done"`) or an array
(`["todos", 0, "done"]`). Numeric segments index arrays.

### Draft a child’s state

`store.update` defaults to the current component's stored state. A parent
using `key` or `each` prefixes the recipe's path. For example, a card in
`board.items["7"]` can use either of these recipes.

```ts
store.update<Card>(draft => {
  draft.title = "Saved";
}, { onSuccess: "paint" });

store.update<Stats>(stats => {
  stats.saves++;
}, { path: "stats" });
```

The second recipe edits `board.items["7"].stats`. Each target is resolved
when the effect runs. Missing targets are skipped, including rows removed
by an earlier effect. Props supplied by the parent stay outside the draft.
Root recipes continue to edit the root. Recipes contain functions, so keep
them in memory when recording effects.

### The store answers its writes

With `onSuccess`, the change answers with a message once it **landed** — and
only when it changed anything (a no-op never answers). The payload is
`{ prev, next }`, the state before and after the write. The message carries
`origin: "store"` so each child boundary can select the right snapshots
for its view diff. This works for any `onSuccess` name.

```ts
const paint = { onSuccess: "paint" } as const;

// In a component whose slice is `users` (the answer arrives already sliced):
"paint"(msg): Effect[] {
  const { prev, next } = msg.payload;
  return [DomPlugin.update(view.diff(prev, next))]; // no target, local ids
}
```

## State is immutable

Every change builds new objects along the path and **keeps the rest
identical** (structural sharing). Untouched branches are the same references,
so the compiled `diff` can skip them with a single `===`. Setting a value to
what it already is changes nothing and records nothing.

> Never mutate the state in place. The store (and `diff`) rely on `===`; an
> in-place mutation is invisible to them.

## History and `restoreEffect`

Each change is recorded as

```ts
{
  (timestamp, effect, restoreEffect);
}
```

`restoreEffect` is the effect that, applied to the state after `effect`,
brings back the state before it. It is computed when the change is applied:

| Change                                           | `restoreEffect`                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| set/merge over an existing value                 | `set` of the old value                                                                |
| set/merge that created new keys                  | `remove` of the topmost key it created                                                |
| change that adds or removes an **array element** | `set` of the whole old array (indices shift, so restoring one element would be wrong) |

`undo` and `restoreTo` apply `restoreEffect`s without recording anything, so
undoing never grows the history. History is capped (`maxHistory`, default
1000); the oldest entries are dropped first.

```ts
store.set("user", null);
// history[0].restoreEffect  →  store.set("user", { name: "Ann" })
```

## Plugin API and options

```ts
createStorePlugin(initial, {
  now: () => number, // clock for timestamps, default Date.now
  maxHistory: number, // default 1000
});
```

`getState()`, `history` (read only). `getIn(state, path)` and
`applyChange(state, change)` are exported pure functions if you need to read a
path or apply a change yourself.

## In tests

```ts
let t = 0;
const plugin = createStorePlugin({ n: 0 }, { now: () => ++t });
plugin.handle(store.set("n", 1), ctx);
plugin.handle(store.set("n", 2), ctx);
plugin.handle(store.restoreTo(1), ctx); // back to n = 1
```
