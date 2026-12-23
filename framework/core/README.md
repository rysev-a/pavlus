# @pavlus/core

## 1. One message, one effect

Start with [the small engine](./examples/00-engine.js). Run it from the repository root.

```sh
node framework/core/examples/00-engine.js
```

The counter starts at 4. You send `{ id: "increment" }`.

1. The store supplies the count through `injectMessage()`. The handler reads `message.injected.store`.
2. `counter(message)` returns `[{ plugin: "store", type: "set", value: 5 }]`. The count is still 4.
3. The engine finds `store` and calls `store.handle(effect, dispatch)`. Now the count is 5.

You can test step 2 by calling the function directly. The plugin does the work.

[The same counter](./examples/01-counter.ts) runs on the real [Engine](./src/engine.ts).
Both versions take `{ store }`. The key `store` tells the engine where to send
an effect with `plugin: "store"`.

```sh
node framework/core/examples/01-counter.ts
```

### One message can return several effects

The [browser counter](../../docs/site/examples/development/increment.ts)
computes the next count once. It returns a store write and a DOM update
together. Both come from the click. No plugin has to observe another one.

```sh
node docs/site/examples/development/run.mjs
```

Compare the [function and class helpers](../../docs/site/examples/development/state-view.ts)
with the [custom report plugin](../../docs/site/examples/development/report.ts).
These are application code. The engine only needs a function that takes a
message and returns effects.

## 2. What if a plugin replies immediately?

[The second experiment](./examples/02-replies.ts) starts at 4. The application
requests two writes. The first asks for a `logCount` reply and the second asks
for `paint`.

```sh
node framework/core/examples/02-replies.ts
```

```text
write 5
write 6
log 6
show 6
```

**Why a queue?** In the sketch, `logCount` would interrupt the two writes
and see 5. The packaged engine finishes both effects, then handles the two
replies in order. Both handlers read 6. If the individual value matters,
include it in the reply payload.

**Who decides when to paint?** The application does. The store sends back
the message ID from the effect. The application handles `paint` by returning
`{ plugin: "view", type: "show", value: count }`. Only the view receives
that effect. Remove the second `onSuccess` and the value still reaches 6,
but the view receives nothing. The plugins never need to know about each other.

## 3. When would I call anything besides dispatch?

| Situation | What to call | What happens |
| --- | --- | --- |
| Listen for a click before any messages arrive | `engine.start()` | Starts plugin listeners. Otherwise the first dispatch starts them. |
| Mount the first view from browser setup | `engine.perform(effect)` | Sends one effect straight to its plugin. |
| An editor loads later | `const remove = engine.use("editor", editorPlugin)` | Installs one plugin. Call `remove()` when it is no longer needed. |

For page-specific cleanup, the application can return cancellation effects when the page closes.

## Using the package

`new Engine(counter, { store })` gives you the engine. The
`createApp({ app: counter, plugins: { store }, init: { id: "increment" } })`
shortcut also starts it and sends the initial message. With `defineHandlers`,
TypeScript infers a `TypedEngineHandle` that checks message IDs, payloads and effects.

Bind methods that use `this` at startup, for example
`controller.dispatch.bind(controller)`. The browser entry point in
`@pavlus/client` also accepts component instances.

## Where the state and plugins come from

The application assigns each plugin a key. For example, two instances of
the same plugin can handle different requests.

```ts
const engine = new Engine(app, { publicApi, adminApi }).start();
engine.perform({ plugin: "adminApi", type: "load" });
```

[plugins.ts](./src/plugins.ts) copies the object's own enumerable keys into a
registry with no prototype. The lookup is `registry[effect.plugin]`. When
spreading objects, JavaScript keeps the last value for a repeated key.
Calling `use` with an active key throws. Built-in effect helpers already
specify a key, so register their plugins under that key, such as `store` or `dom`.

## Read data from several plugins

A plugin can implement `injectMessage(message)`. Before each application call,
the engine collects these values in `message.injected` by registration name.
Each plugin sees the original message. Keep this method synchronous and
read-only. A queued reply sees the values after the current effects finish.

For example, enable injection on the client Store and HTTP plugins.

```ts
const store = createStorePlugin({ count: 0 }, { inject: true });
const http = createHttpPlugin({ inject: true });
const engine = new Engine(({ injected }) => {
  const state = injected!.store as { count: number };
  const requests = injected!.http as string[];
  return [{ plugin: "status", type: "show", count: state.count, busy: requests.length }];
}, { store, http, status });
```

The store returns its current state by reference. HTTP returns an array of
in-flight request IDs, including repeated IDs for parallel requests. Delayed
and queued requests enter the array when they start. With no injectors,
the application receives the original message. The application receives exactly one argument.

## Turn on tracing

Core's `createApp` always starts an `Engine`. For a standalone observer, import
[`DevEngine`](../debug-panel/engine/trace.ts) from `@pavlus/devtools`.
It extends `Engine` and uses the same queue and plugin lifecycle.

```ts
import type { Message, Effect } from "@pavlus/core";
import { DevEngine } from "@pavlus/devtools";

const onStep = (message: Message, effects: Effect[]) =>
  console.log(message.id, effects);
const engine = new DevEngine(counter, { store }, { onStep }).start();
```

With `@pavlus/client`, pass `onStep` or `onDiagnostic` to `createApp` to select
`DevEngine`. The Node.js server accepts `onStep` in `createServerApp`. See the
[DevTools guide](../debug-panel/README.md#inspect-your-application) to connect
plugin replies to their originating effects.

## Where to read next

- [types.ts](./src/types.ts) defines the messages, effects and plugin contract.
- The optional [component host](../debug-panel/engine/host.ts) associates effects with their child’s lifetime
  and cancels outstanding work when a child leaves.
- The [store plugin](../client/src/plugins/store) owns state, changes and undo history.

## Dispatch and replies

The core runs the effects in order and then processes queued replies.
A plugin receives only effects addressed to it. If a plugin throws, completed
writes and I/O remain in effect. The engine discards the pending replies and
rethrows the error.

Core passes the same `engine.dispatch` function to every plugin in both `init` and `handle`. A plugin can save it for asynchronous work.

```ts
import type { Message, Plugin } from "@pavlus/core";

const echo: Plugin = {
  handle(effect, dispatch) {
    dispatch({ id: "echoed", payload: effect.payload });
  },
};

const replies: Message[] = [];
echo.handle({ plugin: "echo", type: "send", payload: 7 }, m => replies.push(m));
```

**Custom plugin migration.** Remove the `name` field from your plugin. Pass
`{ echo }` to the engine in place of `[echo]`, or call `engine.use("echo", echo)`
for a late registration. Keep `plugin: "echo"` in your effects.

Replace `init(api)` and `handle(effect, api)`
with `init(dispatch)` and `handle(effect, dispatch)`. Change `api.dispatch(m)`
to `dispatch(m)`. Put data needed by the plugin in the effect, or pass a
dependency to its constructor. For a follow-up effect, dispatch a message and
return the effect from the application. The host can still call `engine.perform`
directly for operations such as mounting a view.

Plugins now take one type parameter, `Plugin<E>`. Replace `onState` with
an explicit reply from the write and a handler that returns the next effect.
See [migrating plugins that watched state](../docs/core-and-frontend.md#migrating-plugins-that-watched-state).

The engine forwards the data it receives. To carry a value into a later message,
include it in the effect and ask the plugin to return it in the reply payload.
For example, the browser timer supports `time.setTimeout("save", 300, "saveNow", { cardId: 7 })`.
The handler receives `{ id: "saveNow", payload: { cardId: 7 } }`.

**Migration.** The engine and the browser no longer copy `message.ctx` onto effects
or replies. The [server runtime](../server/docs/runtime.md#ctxts) handles
request metadata. Import `withContext` from `@pavlus/server` for custom server code.
See the [dispatch tests](./src/engine.test.ts) for examples.

## Plugin lifetime

Startup calls synchronous `init` hooks in registration order. Messages and direct
effects issued during initialization wait until the entire plugin list has
started. The frontend mounts the view after core startup. Use `mounted` for work
that needs the document.

If initialization throws, the engine discards queued work and calls
`dispose` on started plugins in reverse order, including the plugin that
failed. Later calls on this engine throw the original startup error. Create a
new engine to retry. The engine does not await
promises returned from `init`.

## Starting a plugin later

After an asynchronous module import resolves, `const remove = engine.use("loader", plugin)`
registers the plugin and calls its `init` with `engine.dispatch`.
The name must be unique. Effects can reach it immediately. Call `remove()` to release that registration.
Removal calls the plugin’s `dispose()` hook. The plugin must cancel its own timers,
requests and subscriptions there. A saved dispatch still works after removal,
and messages already in the queue run in order. For requests that may finish
after cancellation, check the plugin’s own abort signal before dispatching.
An initialization error
removes the failed registration so another attempt can use the same name.
