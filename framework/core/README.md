# @pavlus/core

The isomorphic heart of [pavlus](../..): everything that must run identically
in a browser, in Node and in a worker.

- `types.ts` — the whole contract: `Message`, `Effect`, `Plugin`,
  `PluginContext`, `AppFn`.
- `app.ts` — `createApp`: the queue, one call to the app, effects to plugins,
  `onState` on state changes. `App.perform(effect)` applies one effect
  directly (mounting, devtools, tests).
- `handler.ts` — `toHandler`: a function is used as-is, an object with a
  `dispatch(message, state)` method (a frontend component, a backend
  controller) is wrapped structurally — neither package imports the other.
- `store.ts` — the pure store half: `Path`, `StoreEffect`, `StoreChange`,
  `getIn`, `applyChange`.

The frontend package (`@pavlus/client`) adds `mount` on top of `createApp`
and the stateful store plugin; the backend package (`@pavlus/server`) adds
the per-request runtime and its server plugins. Both depend on this one, and
application code that only needs the contract can depend on it directly.

## Dispatch and replies

The core runs a message's effects in order, notifies observers of changed
state, then processes queued replies in order. If a plugin throws, committed
writes and completed I/O remain in effect. The core reports committed changes,
discards pending synchronous replies from that run and rethrows the original
error. After disposal, messages and direct effects are ignored.

Use the context passed to `handle(effect, ctx)` when sending asynchronous
replies. The core carries `message.ctx` through effects, delegated effects and
replies. An explicit context on any of them takes precedence.
See the [dispatch tests](./src/app.test.ts) for examples.

## Plugin lifetime

Startup calls synchronous `init` hooks in registration order. Messages and direct
effects issued during initialization wait until the entire plugin list has
started. The frontend mounts the view after core startup. Use `mounted` for work
that needs the document.

If initialization throws, the core discards the queued work, aborts the
signals and disposes started plugins in reverse order, including the plugin
that failed. The original error reaches the caller. A failed frontend mount
also disposes the app. A normal `dispose()` attempts every cleanup exactly once
and reports multiple failures as an `AggregateError`. A plugin that starts
asynchronous work should honor its context signal. The core does not await
promises returned from `init`.

## Starting a plugin later

After an asynchronous module import resolves, `const remove = app.use(plugin)`
registers the plugin and calls its `init` with the normal plugin context.
The name must be unique. Subsequent effects and state notifications can
reach it immediately. Call `remove()` to release it, or let `app.dispose()`
release all remaining plugins in reverse registration order.
The state provider selected at boot stays fixed. An initialization error
removes the failed registration so another attempt can use the same name.
