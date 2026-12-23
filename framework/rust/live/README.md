# pavlus-live

A Rust build or a running server selects a screen. The browser runs its application function, applies effects through plugins and renders the model through a compiled Wasm view. See [Nodum's screen selection](../../../applications/wasm-suite/server/src/browser.rs) and [the interactive trace](../../../docs/site/rust.html).

## Choose a delivery mode

Use `Catalog::for_mode(mode, files, children)` to choose how the browser receives the same application, plugins and compiled views.

| Mode | Who chooses the next module | Where the code comes from | Normal reload |
| --- | --- | --- | --- |
| `Mode::Static` | A child graph embedded at build time | HTTP files next to the document | Reuses fresh HTTP cache entries |
| `Mode::Hybrid` | Rust sends a screen or child descriptor over the socket | HTTP files at `/pavlus-assets/` | Reuses fresh HTTP cache entries and joins a new socket |
| `Mode::WebSocket` | Rust selects and sends the files | Gzip binary frames after the HTTP bootstrap | A new document requests the files again |

The original `Catalog::new` and `Catalog::with_children` constructors select WebSocket mode. Nodum uses hybrid by default. Orbit, Forge and Pipeline demonstrate WebSocket delivery.

### Serve HTTP modules

Publish the exact filenames in `catalog.http_assets()`. Each key includes the SHA-256 of the uncompressed file. The value provides `mime`, `body` and `gzip`. Set `Content-Encoding: gzip` only for the compressed variant and vary by `Accept-Encoding`. Serve these files with `Cache-Control: public, max-age=31536000, immutable`. Keep HTML fresh so it points to the current build. Only public code belongs in this directory.

The [HTTP loader](browser/http.js) fetches the files for a screen concurrently. It shares pending downloads and verifies the decoded bytes before importing JavaScript or compiling Wasm. A document retains compiled modules in memory. HTTP caching saves network traffic on reload. Resource timing measures transferred bytes independently of compilation time.

### Export static HTML

The [guide build](../../../docs/site/static-rust/src/main.rs) compiles [a template](../../../docs/site/static-rust/src/cache.pavlus) for native HTML and Wasm. Write each asset's `body` into `pavlus-assets/` beside the HTML. Render the initial markup in `#app`, include `#notice` and append `catalog.static_scripts(screen, &model)`. Serve the directory over localhost or HTTPS. A file URL keeps the pre-rendered document and skips HTTP imports.

The [static handler](../../../docs/site/static-rust/src/guide.js) returns store effects for local updates. Its timings plugin reads browser measurements. Clicking **Show files** requests a child through the same `modules` plugin used by Nodum. The [static loader](browser/static.js) follows the declared parent and child names locally. Static pages use normal links and can register their own HTTP plugins.

## Add a screen

1. Compile a native view for HTML and a matching Wasm view with the [Pavlus exports](../README.md#wasm-host-interface).
2. Add the application, view and optional plugins to the app's catalog. Register trusted build files with static names. Each JavaScript file is a self-contained ES module with one default export.
3. Choose a `Screen` from a validated route in Rust. Use the same selection for HTTP rendering, live navigation and redirects.

~~~rust
Screen {
    app: "thread.js",
    view: "thread.wasm",
    plugins: &["composer.js"],
}
~~~

The [application](../../../applications/wasm-suite/browser/thread.js) is a synchronous function of message and model. Return an array of effects. For example, this handler asks the socket plugin to forward a vote.

~~~js
export default function thread(message, state) {
  if (message.id === "vote") return [{ plugin: "ws", type: "event", message }]
  return []
}
~~~

## Core and live session

The [core](browser/core.js) needs only a message handler. Call `use(plugin)` to install a plugin, then `dispatch(message)` to run a batch. All effects of a message finish before the core processes a plugin’s reply. Calling the removal function from `use` disposes that plugin and disables its dispatch callback.

~~~js
import createApp from "./browser/core.js"

const app = createApp(message => [{ plugin: "log", text: message.id }])
const remove = app.use({ name: "log", handle: effect => console.log(effect.text) })
app.dispatch({ id: "hello" })
remove()
~~~

The [session](browser/session.js) wraps a screen handler and manages plugin lifetime. It reserves two internal message IDs.

1. `live.frame` produces a `store` effect of type `apply`. The [store](browser/store.js) applies field replacements, removals and list edits, preserving the previous snapshot.
2. The store replies with `store.updated` and both snapshots. This includes the first frame when the embedded model is already current. The session returns a `dom` effect of type `render`.
3. The [DOM plugin](browser/dom.js) owns the Wasm instance, hydrates matching HTML and applies subsequent edits. After rendering, the session delivers `paint` to the screen handler. The handler also gets application messages with the latest snapshot.

[Bindings](browser/bindings.js) translate clicks and form submissions into messages. Live [events](browser/events.js) also handle `ws` effects. [Router](browser/router.js) handles local links, GET forms and history. Add `data-pv-document` to a link or its container to use normal document navigation.

## Load a child on demand

The screen stays mounted while a child downloads. Register trusted files in `Catalog::for_mode` and name the edges a browser may request. In [Nodum](../../../applications/wasm-suite/server/src/browser.rs) only the thread offers Preview.

~~~rust
Child {
    parent: "thread.js",
    name: "preview",
    app: "preview.js",
    view: Some("preview.wasm"),
    plugins: &["panel.js"],
}
~~~

Set `view: None` for a child that only computes effects. The [modules plugin](browser/modules.js) is delivered to screens with declared children. The parent returns a load effect, then handles the completion as an ordinary message.

~~~js
function thread(message, state, children) {
  switch (message.id) {
    case "preview":
      return [{
        plugin: "modules", type: "load", name: "preview",
        onSuccess: "preview.ready", onError: "preview.failed"
      }]
    case "preview.ready":
      return [{ plugin: "composer", type: "read" }]
    case "composer.draft":
      return children.preview?.({ id: "open", draft: message.draft }) ?? []
    case "preview.close":
      return [{ plugin: "modules", type: "unload", name: "preview" }]
    case "preview.failed":
      return [{ plugin: "ws", type: "notice", text: "Preview unavailable." }]
    default:
      return []
  }
}
~~~

The parent chooses which message and state to pass down. A child returns ordinary effects. Its private plugin names are scoped automatically, so two children can each define a plugin named `panel`. A plugin emitting `close` in the preview sends `preview.close` to the parent. A child can request its own children. For example, an admin child loading `users` results in a server request for `admin.users`.

A child plugin receives `root`, `signal`, scoped `dispatch` and `send` callbacks and, for a compiled view, `render(element, model)`. The first render creates a Wasm instance for that child. Later calls update the same element. Use the abort signal for listeners and asynchronous work. Clear timers and release other resources in `dispose`. See [the panel](../../../applications/wasm-suite/browser/panel.js).

### What happens on a slow connection?

- Each navigation gets a new `nav` number at the instant the user leaves. The current screen’s local plugins and descendants are removed immediately. The next visit starts from a fresh model so a skipped frame cannot invalidate a list delta. Live updates within a visit continue to use deltas.
- Each child request also has a unique ticket. Repeated clicks while pending share a single request. Unloading the child invalidates pending requests throughout its subtree. Only a matching visit and ticket may mount the child or send success or failure messages.
- In-flight bytes can still arrive. The loader verifies and caches files for the document. Keep module top levels free of side effects. Install listeners inside plugin factories or hooks. In both live modes a new request for cached code still goes to Rust to confirm the current parent allows it.
- Navigation cannot undo a write already accepted by the server. Authorize actions independently of which screen or child issued them.

## Add a plugin

Export a factory that returns an object with a unique `name` and the hooks it needs. The [composer](../../../applications/wasm-suite/browser/composer.js) shares one implementation between Nodum and Orbit.

| Hook | When it runs |
| --- | --- |
| `init({root, signal, send, dispatch, getState})` | Once per installation. Pass `signal` to event listeners. Use `dispatch` to deliver a message to the active application. |
| `before(previous, next)` | Before rendering, e.g. to remember the scroll position. |
| `paint(previous, next, frame)` | After DOM changes. The application then receives `{id: "paint", previous}`. |
| `handle(effect, form)` | When the application names this plugin in an effect. The optional form stays outside the application. |
| `disconnect()` | The visit ends or the socket closes. The document retains its model and DOM during reconnect. |
| `dispose()` | The child unloads or the screen scope ends. Its signal aborts before removal. |

## Serve the document and socket

- Render the page inside `#app`, add `#notice` for messages, set `data-build` on the HTML element to `catalog.build` and append `catalog.scripts(&model)`. For WebSocket mode serve `BOOTSTRAP` at `/live.js`. The document pins the compressed frames. Hybrid pages load a fingerprinted bootstrap and pin the uncompressed HTTP responses.
- [The live loader](browser/socket.js) opens `/live` and sends `join` with `url`, `build`, `snapshot` and `have`. Call `catalog.join(&join)`. For a build mismatch send `{"reload":true}`. A matching `matches_snapshot` on the first join lets the server skip sending the initial model again.
- Compute model deltas with `changes(&previous, &next)`. Use a null previous model and `reset: true` for a fresh snapshot. Pass a JSON object with `changes` plus any `ack`, `notice` and `push` fields to `delivery.frames(screen, update)`. Forward the returned text and binary WebSocket frames in order. See [the Axum adapter](../../../applications/wasm-suite/server/src/main.rs).
- For browser navigation call `delivery.navigate(nav)` with the supplied visit number, then send a new screen with a full model and `reset: true`. For `module` requests route the JSON through `delivery.child_frames(&request)` and forward its result in order. A ticket without a child descriptor means the load was refused.
- In WebSocket mode a `load` frame lists missing files. Each follows as one gzip binary frame. The loader verifies, decompresses and imports JavaScript or compiles Wasm. The final JSON frame activates the screen and applies the model. Ordinary updates carry just JSON.
- Modules live in memory for the document's lifetime. Revisiting a screen reuses its compiled code, creates a new Wasm instance if the view changed and reinstalls any missing plugins. A reconnect reports cached filenames and requests the current model.

Use a modern browser on localhost or HTTPS with Web Crypto, DecompressionStream and WebAssembly. Allow Wasm compilation and blob module imports in the page policy. Live modes also need socket access. Static exports use a small inline module entry. The hashes tie files to the initial HTML. JavaScript runs with the page's privileges. Keep the document, build inputs and server trusted. Authorize actions and validate input on the server.

## Test

~~~sh
cd framework/rust
cargo test --locked -p pavlus-live
node --test live/tests/core.mjs
~~~

The [browser suite](../../../applications/wasm-suite/tests/browser.mjs) checks the files actually delivered to Chromium, a failed digest check, plugin-only navigation, hydration and reconnects.
