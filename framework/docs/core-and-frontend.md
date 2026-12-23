# Pavlus core and frontend behavior

A card can run alone, inside a board or as one item in a keyed list. Its
handler works with local state and local message names in all three cases.
Run the [examples](./examples/core-and-frontend.mjs) from the workspace
root with Node 24 to see the five changes in action.

```sh
node framework/docs/examples/core-and-frontend.mjs
node framework/docs/examples/keyed-lists.mjs
```

## 1. Child recipes edit the child's stored state

When the board receives `card.7.rename`, the card receives `rename`. Both
`store.set("title", "Saved")` and the following recipe update
`items["7"].title`, even when the board has its own title.

```ts
store.update<Card>(draft => {
  draft.title = "Saved";
}, { onSuccess: "redraw" })
```

Each [namespace](../client/src/component/mod.ts) prepends its state path.
An optional `path` in the second argument selects a deeper object or array
relative to that component. The [store](../client/src/plugins/store/mod.ts)
looks up the target when the effect runs. A removed row stays removed. Props
supplied by the parent stay outside the draft. A changed recipe records one
history entry and sends one requested reply. A no-op does neither.

Root recipes still draft the root. If a child previously relied on editing
its parent through a recipe, move that write to a parent handler.
[Tests cover isolation and undo.](../client/src/component/recipes.test.ts)

## 2. A failed dispatch leaves a clean queue

The [core](../core/src/engine.ts) applies effects in order, then drains replies
in the order they arrived. If a plugin throws during `save`, completed writes
stay committed. The engine discards pending replies and rethrows the original
error. A later `refresh` starts with an empty queue and reads the current state.

A host can call `app.perform` to send one effect to a plugin. A reply still
goes through the application. [See the queue tests.](../core/src/engine.test.ts)

### Migrating plugins that watched state

Change `Plugin<E, S>` to `Plugin<E>`. The engine no longer calls `onState`.
Remove `followState` and `updateDomOnStateChange` from client setup.
Choose which writes should repaint in the application.

```ts
case "increment":
  return [store.set("count", state.count + 1, { onSuccess: "paint" })];
case "paint":
  return [DomPlugin.commit()];
```

For a mounted compiled view, `commit()` compares the last rendered state
with the current state. To paint once after several writes, put one
`DomPlugin.commit()` at the end of the effect list. For a component that
computes its own patches, use `DomPlugin.update(view.diff(prev, next))` in
the reply handler. A direct view uses `directEffector.update(prev, next)`.
The store reply supplies `prev` and `next` in `message.payload`.

## 3. A reply has a destination and a payload

- A store reply carries `origin: "store"`. A child gets its own `prev` and
  `next` snapshots even for a custom reply name. A price comparison such as
  `{ prev: 10, next: 20, currency: "EUR" }` stays intact.
- [Built-in reply fields](../client/src/plugins/replies.ts) are checked against
  the plugin effect types. For example, `canvas.frames("animate", "tick")`
  becomes `onFrame: "card.7.tick"`. The timer or animation ID stays local
  unless a parent deliberately qualifies it.
- Pass data for a later message in the effect. For example,
  `time.setTimeout("save", 300, "saveNow", { cardId: 7 })` sends
  `{ id: "saveNow", payload: { cardId: 7 } }` when the timer fires.
  The plugin uses the API passed to `handle` so the timer shares the
  lifetime of the child that created it.

[Client tests](../client/src/component/replies.test.ts) exercise reversed
completion order. The [composition example](../../docs/site/composition/app/modules.ts)
prefixes both the request ID and the cancellation ID. Its
[test](../../docs/site/composition/tests/trace.test.ts) saves two cards,
cancels card 7 and checks that only card 8 receives `saved`.

## 4. Keyed rows validate once when order stays the same

[Render](../client/src/compiler/emit/render.ts) and
[diff](../client/src/runtime/helpers.ts) reject duplicate stringified keys
with the loop line and both row positions. When key sequences match, a single
index validates both lists. The compiled binding checks still run, including
outer state changes. Reorders use the existing
[minimum-move algorithm](../client/src/runtime/list-order.ts).

For `for row in rows key row.id` with `li {row.name}`, the example counts
reads during one compiled diff, before applying patches to the DOM.

| Change to 1,000 rows | Key reads | Name reads | Patches |
| --- | ---: | ---: | --- |
| Same array | 0 | 0 | None |
| New array, same row objects | 2,000 | 0 | None |
| Edit one row | 2,000 | 2 | Text |
| Move and edit, sharing unchanged rows | 2,000 | 2 | Move, text |
| Move and edit, copying every row | 2,000 | 2,000 | Move, text |

Sharing unchanged rows avoids reading 999 unchanged names. Two different
arrays still require a scan to establish key order.
[Tests cover duplicate keys, moves, edits and index bindings.](../client/src/compiler/keyed.test.ts)

### Local measurements

The [benchmark](./examples/keyed-lists.mjs) compares the original two-index
diff with the equal-order optimization on Node 24.21.0. Times are median
microseconds per compiled diff across nine batches. The last columns estimate
JavaScript heap allocations per diff in a separate V8 sampling pass. They
exclude external buffers. Each case produces one patch. Timings and sampling
vary between runs, especially for inserts and reorders.

| Rows | Change | Before µs | After µs | Before KiB | After KiB |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1,000 | Edit | 122 | 51 | 197 | 70 |
| 1,000 | Insert | 118 | 116 | 196 | 196 |
| 1,000 | Move last to first | 120 | 121 | 224 | 224 |
| 10,000 | Edit | 1,597 | 563 | 2,744 | 1,053 |
| 10,000 | Insert | 1,694 | 1,497 | 2,742 | 2,737 |
| 10,000 | Move last to first | 1,576 | 1,559 | 2,965 | 2,959 |

## 5. The first client template runs in tests

The [client README](../client/README.md) computes `hasTabs` in component
code. The template reads `if hasTabs`. The [documentation test](../client/src/compiler/readme.test.ts)
compiles every `pavlus` fence, mounts the first template, and checks its
empty, loading and populated states. After a reorder the same tab node sends
its new index.
