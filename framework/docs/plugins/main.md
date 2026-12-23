# Plugins

Application code in pavlus is pure: it takes a message and the state and
returns **effects**, plain data that describe what should happen. It never
touches the DOM, the network, the clock or the console. **Plugins** do that.

```
DOM event / HTTP reply / timer tick / WS frame
        │  plugins turn the outside world into messages
        ▼
  core:   app(message, state) → effects[]        pure, deterministic
        │  effects are plain data: { plugin: "http", type: "request", ... }
        ▼
  plugin: does the side effect, owns its own mutable state,
          and sends the result back as a message
```

| Plugin         | Does                                                                                                    | Doc                                  |
| -------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `store`        | holds the application state and its history                                                             | [store.md](./store.md)               |
| `dom`          | renders views, patches the DOM, owns every event listener; the sensors (`watch`, `wheel`, `drag`)       | [dom.md](./dom.md)                   |
| `http`         | requests, cancellable by id                                                                             | [http.md](./http.md)                 |
| `ws`           | WebSocket connections by id                                                                             | [ws.md](./ws.md)                     |
| `time`         | clock, timeouts and intervals, cancellable by id                                                        | [time.md](./time.md)                 |
| `logger`       | writes log entries to the console                                                                       | [logger.md](./logger.md)             |
| `router`       | URL and history                                                                                         | [router.md](./router.md)             |
| `localstorage` | saved data between visits (`localStorage`, RAM as a fallback)                                           | [localstorage.md](./localstorage.md) |
| `document`     | the clipboard, a URL, the shortcuts, the media queries, the full screen, the prefix of an embedded page | [document.md](./document.md)         |

## Using plugins

```ts
import { createApp } from "@pavlus/client";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";

createApp({
  app: dashboard, // a function, or an instance of a class extending Component
  plugins: {
    store: createStorePlugin(initialState), // the state lives here
    dom: new DomPlugin(),
    http: createHttpPlugin(),
  },
  mount: "#app", // render the app's view here; sends `mounted`
  init: { id: "init" }, // the first message, if any
});
```

- The application gives each plugin a key. The engine sends each effect to
  `plugins[effect.plugin]`. Register the HTTP plugin as `http` for the HTTP helpers.
- A missing key throws when the engine handles that effect. JavaScript resolves
  repeated object keys before startup. For a late registration,
  `app.use("clipboard", clipboard)` rejects an active key and otherwise returns
  a function that removes the plugin.
- Import plugins one by one from
  `@pavlus/client/plugins/<name>`, or everything from one place:

  ```ts
  import {
    DomPlugin,
    createHttpPlugin,
    createStorePlugin,
    storeEffector as store,
  } from "@pavlus/client/plugins";
  ```

  Importing the barrel runs no code (the package is marked `sideEffects:
false`), so a bundler keeps only what you use.

## Effectors: building effects

An effect is just an object, and you can write it by hand:

```ts
{ plugin: "store", type: "set", path: "status", value: "loading" }
```

Each plugin also ships an **effector**, a small object of builder functions
that returns exactly that object, typed, so a wrong field is a compile error
and handlers read like sentences. Import it with a short alias:

```ts
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { loggerEffector as log } from "@pavlus/client/plugins/logger";

class Users extends Component {
  load() {
    return [
      store.set("status", "loading"),
      http.request({
        id: "users",
        url: "/api/users",
        onSuccess: "loaded",
        onError: "failed",
      }),
      log.info("loading users"),
    ];
  }
}
```

| Plugin       | Effector                                         | Alias used in the docs | Defined in                        |
| ------------ | ------------------------------------------------ | ---------------------- | --------------------------------- |
| store        | `storeEffector`                                  | `store`                | `src/plugins/store/helpers.ts`    |
| dom          | `DomPlugin` statics, `domEffector` (the sensors) | `DomPlugin`, `dom`     | `src/plugins/dom/mod.ts`          |
| http         | `httpEffector`                                   | `http`                 | `src/plugins/http/helpers.ts`     |
| ws           | `wsEffector`                                     | `ws`                   | `src/plugins/ws/helpers.ts`       |
| time         | `timeEffector`                                   | `time`                 | `src/plugins/time/helpers.ts`     |
| logger       | `loggerEffector`                                 | `log`                  | `src/plugins/logger/helpers.ts`   |
| router       | `routerEffector`                                 | `router`               | `src/plugins/router/helpers.ts`   |
| localstorage | `localStorageEffector`                           | `storage`              | `src/plugins/localstorage/mod.ts` |
| document     | `documentEffector`                               | `doc`                  | `src/plugins/document/mod.ts`     |

Import an effector from the plugin's entry point or from the `plugins` barrel
(both re-export it). An effector does nothing by itself: it builds data, the
core hands that data to the plugin.

## Messages come back

Most plugins answer later (a response, a timer, a frame). The effect says
which message id to answer with, and the plugin dispatches
`{ id, payload }` into the application:

```ts
http.request({
  id: "users",
  url: "/api/users",
  onSuccess: "loaded",
  onError: "failed",
});
// ... later the application receives:
//   { id: "loaded", payload: { status: 200, data: [...] } }
```

`namespace` prefixes the [reply fields declared by each built-in plugin](../../client/src/plugins/replies.ts).
For example, `loaded` becomes `users.loaded`. The list includes `onFrame`
for canvas, `onEnded` for audio and `onMounted` for DOM and SVG. Custom
plugins can use `replyTo`, `onSuccess`, `onError`, `onOpen`, `onMessage`,
`onClose` or `onChange` to get automatic prefixes.

Keep the callback passed to `handle(effect, dispatch)` for asynchronous replies.
Calling `dispatch({ id: effect.replyTo, payload: effect.payload })` sends
exactly those fields. This keeps the reply tied to the original operation
for cancellation and tracing. Include any data the next handler needs in
the reply itself.

## Who owns what

- The **store** plugin owns the application state. Plugins work independently.
  The application requests a reply with `onSuccess: "paint"` when a write
  should lead to a render. Its handler uses the `prev` and `next` snapshots
  to compute a `DomPlugin.update(patches)` effect. The application can also
  return `DomPlugin.commit()` after the writes. A root can use the
  `paintOnWrite(app)` helper to add a paint reply to writes that lack one.
- Every plugin owns its **private mutable state**: the DOM plugin its
  listeners, http its running requests, time its timers, ws its sockets.
  Application code never sees it and never needs to clean it up.
- Anything with an **id** (`http` requests, `time` timers, `ws`
  connections) is replaced when the same id is used again, and can be
  cancelled by id. That is how debouncing and "latest request wins" are
  written without any state in the application.

## Order and errors

- Messages are processed strictly one at a time. Effects of one message are
  handled in the order they were returned. A message dispatched by a plugin
  while handling an effect is queued and processed after the current one.
- More than `maxMessagesPerTick` (10 000) messages in one go is reported as a
  message loop.
- An error thrown by a plugin's `handle` propagates out of `dispatch`.
  Expected failures (a failed request, a closed socket) are not exceptions:
  they come back as messages.

## Testing

Every plugin takes its outside world as an option, so tests need no mocking
library and no real network, clock or browser:

| Plugin       | Option                                                              | What to pass                          |
| ------------ | ------------------------------------------------------------------- | ------------------------------------- |
| http         | `fetch`                                                             | a fake `fetch`                        |
| time         | `now`, `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval` | a fake clock, or `vi.useFakeTimers()` |
| ws           | `create`                                                            | a function returning a fake socket    |
| logger       | `sink`                                                              | an object whose methods collect calls |
| router       | `window`                                                            | a jsdom window                        |
| dom          | `document`                                                          | a jsdom document                      |
| store        | `now`, `maxHistory`                                                 | a counter for timestamps              |
| localstorage | `storage`                                                           | a map-backed store                    |
| document     | `document`                                                          | a fake document collecting listeners  |

Application code is pure, so most tests do not need plugins at all: call the
component with a message and a state and compare the returned effects (with
effectors, compare against `store.set(...)` itself).

```ts
import { toHandler } from "@pavlus/client";

expect(toHandler(dashboard)({ id: "reload" }, state)).toEqual([
  store.set("users.status", "loading"),
  http.request({
    id: "users",
    url: "/api/users",
    onSuccess: "users.loaded",
    onError: "users.failed",
  }),
]);
```

## Writing your own plugin

A plugin is an object. Give it strong types for its effects, and ship an
effector so using it feels like the built-in ones.

```ts
// clipboard/mod.ts
import type { Plugin } from "@pavlus/client";

export type ClipboardEffect = {
  plugin: "clipboard";
  type: "write";
  text: string;
  onSuccess: string;
  onError: string;
};

export interface ClipboardOptions {
  /** Defaults to `navigator.clipboard`; replace it in tests. */
  clipboard?: Pick<Clipboard, "writeText">;
}

export function createClipboardPlugin(
  opts: ClipboardOptions = {},
): Plugin<ClipboardEffect> {
  return {
    handle(effect, dispatch) {
      const clipboard = opts.clipboard ?? navigator.clipboard;
      clipboard.writeText(effect.text).then(
        () => dispatch({ id: effect.onSuccess }),
        (error) => dispatch({ id: effect.onError, payload: String(error) }),
      );
    },
  };
}
```

```ts
// clipboard/helpers.ts
import type { ClipboardEffect } from "./mod.ts";

export interface ClipboardEffector {
  /** Copies `text`; replies `onSuccess`, or `onError` with the reason. */
  write(
    text: string,
    replies: { onSuccess: string; onError: string },
  ): ClipboardEffect;
}

export const clipboardEffector: ClipboardEffector = {
  write: (text, replies) => ({
    plugin: "clipboard",
    type: "write",
    text,
    ...replies,
  }),
};
```

Checklist:

1. Choose a **registration key** that matches `effect.plugin`.
2. **Type the effects** as a union on `type`, and use the reply field names from
   the list above for message ids.
3. **Take the outside world as an option** (`fetch`, a socket factory, a
   clock) so the plugin is testable.
4. **Own your state** and clean it in `dispose()` (the core calls it in
   reverse order when the app is disposed). Use ids to make operations
   replaceable and cancellable.
5. **Never throw for expected failures**: dispatch an error message.
6. **Ship an effector**, an exported interface plus a constant annotated with
   it. (JSR requires an explicit type on every exported constant, and the
   interface is also where the doc comments live.)
7. Use `init(dispatch)` to listen for external events. A state provider
   also exposes `getState()` (see [store.md](./store.md)).
8. Write a short doc like the ones in this folder.

The contract, from `framework/core/src/types.ts`:

```ts
interface Plugin<E extends { plugin: string; type: string }> {
  init?(dispatch: Dispatch): void;
  handle(effect: E, dispatch: Dispatch): void;
  dispose?(): void;
}
type Dispatch = (message: Message) => void;
```
