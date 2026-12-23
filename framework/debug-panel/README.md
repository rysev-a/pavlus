# Pavlus DevTools

Follow one message through an application, see how parents transform child effects, and trace asynchronous replies back to the effect that produced them.

[Try the interactive example](https://pavlus.dev/docs/devtools/) · [Download and test the extension](https://pavlus.dev/docs/devtools/#install) · [Build and package](PUBLISHING.md)

## Isolate a component in Playground

Open a development app with the debug agent and select a message or a component in the live panel. **Playground** opens inside the inspected page. Select a captured invocation to see exactly what reached that handler after its parent selected state and narrowed the message. The root and each visited child have separate entries.

- Edit **Local state** and click **Preview state**. Edit **Message** and click **Run message**, or interact with the preview. A plain function with no template can still run messages.
- Expand a turn to inspect its local effects before the parent transforms them. The private store applies writes, including draft recipes, and dispatches their success messages. The turn list keeps the latest 50 messages. Automatic replay stops after 32 messages per interaction.
- For external effects, enter a JSON reply payload and choose the matching success, error or reply route. Each choice resolves only that effect. To simulate another plugin, enter its reply as a message. **Reset** restores the original capture.
- Check the module path, exported name and kind at the bottom. **Export test** downloads a Vitest assertion for that turn's input and effects. Save it relative to the import path. Review redacted values and adjust imports or constructors if needed. Function-valued effects are matched by type. Check a recipe's resulting state separately.

The agent loads the [Pavlus application](playground/open.ts) on demand. Use the Pavlus Vite plugin to compile its template. Pass the application to `createPavlusDebug({ app })` and install the observer as shown below. No special component registration is required. Executable components stay on the page. Offline trace files and backend metadata have no executable handlers.

Isolation assumes pure handlers and views. The preview uses a sandboxed iframe and a separate DOM plugin. The simulator never sends returned HTTP, timer, WebSocket or other external effects to live plugins. Code that calls external APIs directly or mutates a component instance can still have side effects. Use trusted development applications with JSON-compatible state. Inputs are copied locally as JSON, so prototypes, functions and undefined fields do not survive. Cycles and captures over 500,000 characters are skipped. The agent retains up to 100 recent steps within a four-million-character budget. Reloading the page clears captures.

## Arrange plugins in Flow

Drag a plugin to move it, or drag a group heading to move the group. The layout stays in place as you step through messages. **Fit diagram** restores the default layout. These moves only affect the diagram.

## Follow an HTTP request through the server

Pass `onPlugins: trace?.onPlugins` to `createServerApp` alongside `onStep`. The server reports plugin names before initialization, including the built-in requests plugin. Flow displays the backend group after the first traced response. Click an idle plugin to find its last recorded effect.

Stockroom's [browser entry](../../applications/stockroom/frontend/main.ts) passes the agent's optional `traceFetch` to the HTTP plugin. The [server entry](../../applications/stockroom/backend/server.ts) attaches the [HTTP observer](fullstack/http.ts) to the response plugin and passes its handler and step observer to the server application. Both ends must opt in. Only enable this on a local development server.

A same-origin HTTP request carries a development header identifying the originating message sequence and effect index. The server groups work by its own request ID, tracks plugin reply origins and returns the collected steps with the JSON response in a separate header. The browser checks the correlation, assigns local graph IDs and connects the server response to the browser callback. Requests with the same application-level ID can finish in any order.

The trace covers Pavlus messages and effects up to `http.respond`, including cache plugins, SQL operations, parameter counts, explicitly allowed table names, elapsed times, row counts, status codes and failure routes. Keep route, plugin and message names free of sensitive data. It excludes SQL text, cache keys, parameter values, returned records and raw exception text. Ordinary browser-side messages can still contain private data. Direct calls outside Pavlus, streaming responses and requests that never return a response need separate instrumentation. A trace exceeding 32 steps, 32 effects per step or 6,000 encoded characters is flagged as truncated instead of sending a partial graph.

## Follow an action across the stack

[Orbit’s two-user example](../../applications/orbit/README.md#trace-two-users-in-pavlus-devtools) serves the same Causality panel as the extension. Open the private link in the terminal. **Jump to action** finds a handler among page loads and background work. Select a query to inspect the SQL operation and parameter count. Select its PostgreSQL reply to inspect elapsed time and affected rows. **Causes** includes every contributing read when a render joins parallel queries.

The [development entry](../../applications/orbit/debug/start.ts) connects three pieces.

- [The server observer](fullstack/server.ts) attaches to `createServerApp` through `onStep`. Wrap the Live and WebSocket plugins with `trace.plugin`. Instrument local database adapters with `trace.query` when they invoke the PostgreSQL plugin directly. Ordinary effects returned through the core already have an origin.
- [The browser observer](fullstack/browser.ts) is passed to `startLive` only in the [debug entry](../../applications/orbit/debug/runtime.ts). Each WebSocket connection has separate identifiers in both directions. A shared refresh records its contributing writes. Tab numbers identify connections and can change on reconnect.
- [The panel host](fullstack/panel.ts) listens on a separate loopback port. Its private URL grants read access to the most recent 1,500 steps and new events. The inspected Orbit pages receive only their own application frames and local correlation numbers. The panel also relays the recording to the Pavlus extension when you inspect the private page.

The collector and panel require `NODE_ENV=development`. Keep message and effect names free of sensitive data. This recording retains structural metadata, optional approved table names, timings and counts. Form values, raw SQL, parameter values, cookies, HTML and result rows stay out of the recording. The transport adapter targets Pavlus Live JSON frames and reserves `__pv` and `__pavlus` for development.

## Debug in a bottom dock

In Chrome or Firefox, dock developer tools at the bottom of the browser and select **Pavlus**. At 600 pixels of panel height or less, the panel uses single-line message rows and a compact toolbar. Wide canvases place plugins on the left and expand components to the right. Messages enter the tree and effects return toward the plugins. A tall canvas shows the same trace from top to bottom.

Drag either divider to change the space for the canvas. The two pane buttons hide the message list or inspector. Use **Fit diagram** to restore automatic sizing after zooming or panning.

## Follow an interaction

Run `npm run debug:example` and open [Inventory](http://127.0.0.1:5226/). The example hosts the real panel in a bottom dock. It works with no extension installed.

1. Choose **Edit product**, then select `editor.mounted` and **Causes**. The solid arrows trace the click through the HTTP request, response and editor mount. The dashed arrow shows which effect installed the click handler.
2. Select `dom.click` to compare the event target with the listening element. Choose **What next?** to see both focus and the timer. **Full graph** shows all retained interactions, including unrelated input.
3. Choose **Add stock**, then inspect `stockChanged`. The frame came through a WebSocket subscription. A send that happened just before the frame does not establish a causal link.
4. Choose **Pick element** in a live session, then click a Pavlus DOM element on the page. The picker consumes that click. Follow the links to its creation, last tracked update or current event handlers. Escape cancels the picker. It also expires after 15 seconds.

Drag the background to pan, scroll to zoom, or use **Fit diagram**. **Show in flow** opens the component view of the selected call. Offline recordings retain the graph. The agent and panel have bounded histories, so the first visible link may refer to an effect outside the recording.

### Isolate one flow

Select an input, message or effect in **Causality** and choose **Isolate flow**. You can also use the isolate icon on a message row or a Console effect. The graph keeps its layout, zoom and pan. The highlighted line connects earlier inputs and listener registrations to the selected call and its final reply or effect. Other cards and connections fade to 30% opacity. The message list and inspector focus on the highlighted line.

At a fork, the panel follows the longest recorded reply path. Recording order breaks ties. Click any faded card to highlight its flow, or select the fork and use **Continue with** in the inspector to choose another branch. A listener registration can explain an earlier click. Following a later independent click requires choosing that input explicitly.

Live recording continues in the background. New replies extend the line while parallel activity stays dimmed. Press **Esc** or click the **×** beside the isolated call to restore the previous view and search. If the selected call leaves the recording buffer, the panel resumes following new calls.

### Generate a regression test

In an isolated flow, choose **Generate test**. Check the suggested module path
relative to the destination test file, the export name and whether the export
is a class or a function or instance. Choose **Download test** and save the
file in a Vitest project that can import the handler and its templates.

The test calls the handler at the isolation anchor with the local message and
state. It compares all the effects from that invocation before parent
transformations. It does not execute plugins or replay the other messages.
Function-valued effects are checked with `expect.any(Function)`. Test the
recipe's behavior separately. The generator needs a complete, unambiguous
invocation and serializable inputs. It rejects truncated snapshots and
direct plugin calls. Redaction uses the trace export field list. Review data,
URLs, imports and any masked values before running or sharing the test.

### Instrument a plugin

Use the same `dispatch` function when an asynchronous reply arrives. [DevEngine](engine/trace.ts) links that reply to the plugin name, message sequence and effect index. To describe an external event, type the plugin’s callback as `InputDispatch` from `@pavlus/devtools`. Its optional second argument stays out of application messages.

~~~ts
// One reply to this effect. DevEngine retains the exact originating effect.
dispatch({ id: "loaded", payload: result }, {
  type: "response", label: requestId, detail: { status: 200 },
})

// A stream can deliver many unrelated inputs on the same subscription.
dispatch({ id: "changed", payload: frame }, {
  type: "message", label: topic, subscription: true,
})
~~~

When a plugin delegates callbacks to a long-lived listener, import `debugInfo` from `@pavlus/devtools/dispatch` and save `debugInfo(dispatch)?.trace?.origin` alongside that listener and pass the saved origin as `subscription` on delivery. Replace it when rebinding, and discard it when removing the listener. A normal `dispatch(message)` still records the effect-to-message link.

Use short labels and scalar metadata. Leave credentials, text content and native objects out of the metadata. Ordinary application payloads and event values can still contain private data. Review the export before sharing it.

## Try a recording

Run `npm run debug:preview` from the workspace root and open [the example](http://127.0.0.1:5218/panel.html). The same panel runs in a browser tab or in the extension.

The example records a real Pavlus application with simulated HTTP and DOM plugins. Two cards both send a request named `save`. Card 8 finishes first.

1. Select `board.card.7.save` and press Play. Watch the message narrow to `card.7.save` and then `save`.
2. Select Card 7. Compare its local `onSuccess: "saved"` with `onSuccess: "board.card.7.saved"` at the HTTP plugin.
3. Select `board.card.7.paint` and open **Why?**. Follow the links back through `store.merge` and `http.request`. The trace uses effect identities, so the two saves stay separate even if their replies arrive in reverse order.
4. Open **Time travel** and choose the first change. Compare the recorded values before and after that message.

## Inspect your application

The two extension folders include built files. After changing the panel source, run `npm run debug:build` and reload the extension and the inspected page.

- **Chrome or Chromium** — Open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose [framework/debug-panel/extension](extension). Open DevTools and select **Pavlus**. The standalone window uses Ctrl+Shift+V (Cmd+Shift+V on macOS) if the shortcut is available. You can remap it at `chrome://extensions/shortcuts`.
- **Firefox** — Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and choose [extension-firefox/manifest.json](extension-firefox/manifest.json). Open the **Pavlus** tab in DevTools. The temporary installation lasts until Firefox quits.

Wrap the client factory in your development entry point. The application and
its plugin keys stay the same. A dynamic import keeps the browser agent out
of production builds.

```ts
import { createApp } from "@pavlus/client";

const start = import.meta.env.DEV
  ? (await import("../../../framework/debug-panel/agent/pavlus-debug-agent.ts"))
      .withDevTools(createApp, { name: "Board" })
  : createApp;

const app = start({ app: root, plugins });
```

The [wrapper](agent/pavlus-debug-agent.ts) creates one recorder per app.
Pass `{ enabled: false }` to get the original factory back. This choice is
made at startup. The wrapper preserves ordinary two-argument `onStep`
listeners, decorates the initial plugins without changing their methods,
and detaches the recorder on disposal or a failed start. Keep debugging
limited to trusted local development pages.

### Manual agent setup

Use the lower-level API if you need the agent before creating the plugins,
for example to pass `debug.traceFetch` to the HTTP plugin. Choose one setup
per application.

```ts
import { createApp } from "@pavlus/client";
import { createPavlusDebug } from "../../../framework/debug-panel/agent/pavlus-debug-agent.ts";

const debug = createPavlusDebug({ name: "Board", app: root });
const watched = { ...plugins, debug: debug.plugin };
debug.watch(watched);
const app = createApp({ app: root, plugins: watched, onStep: debug.onStep });
```

Pass `debug.onStep` directly. Its opt-in trace flag asks `DevEngine` to record each component boundary and connect plugin callbacks to the originating effect. Rebuild the inspected app with the matching core, client and agent for this detail. Existing two-argument observers keep their normal behavior. Each app on the page gets its own agent. Use `app.dispose()` when unmounting.

Keep the agent in development builds. It exposes application values and store controls to the inspected page via `window.postMessage`. If the panel is waiting, reload the page after installing the extension, then select **Rescan**. You can check `globalThis.__pavlusDebug` in the page console.

## Inspect state dependencies

Run `npm run debug:example`, choose **Edit product**, then select `loaded` in **Details**. The handler reads `name`. Its first effect writes `draft` and `category`. Select the second effect, `dom.mount`, to see that the application state stayed the same. Change the name and select `save`. The handler reads `draft` and only consults the old name if the trimmed draft is empty.

- **State reads** lists properties accessed during the synchronous handler call. Each root and namespaced child invocation has a separate list relative to the state it received. Selecting the child slice can itself read properties in the parent. Helpers called inside the same handler share that list. A read alone does not establish why a branch was taken.
- **State changes** compares immutable snapshots immediately before and after each returned effect or direct `app.perform`. The paths are relative to the store root. Synchronous delegated work is included in the dispatching effect. A queued reply gets its own step. A plugin that mutates an existing object in place can hide a change.
- A development agent enables this automatically with Vite's `import.meta.env.DEV` or Node's `NODE_ENV=development`. Omit the agent entirely from a production entry point. Production builds and older recordings have no dependency sections. Reading a trace offline requires no instrumentation.

The agent uses temporary proxies for plain objects and arrays. It restores ordinary state references returned inside plain effect data before plugins receive them. Code that compares a proxy with an external object by identity, clones a proxy inside a handler or captures a proxy in a callback can behave differently. Pass `trackState: false` to `createPavlusDebug` to disable these observations while retaining the message graph.

The inspector previews up to 100 fields per handler or effect, 24 levels and 180 characters per string. It skips unchanged references, limits work on large or cyclic structures and flags partial results. Treat frozen nested values, class instances, symbol properties and aliases as opaque or partial. Review exports before sharing. The export mask also covers the paths of reads and both values in changes.

### Find the write behind a value

Click an underlined field in **State reads** to highlight the flow that supplied its value. The link uses the last recorded change **before** the selected handler ran. A handler that increments a counter therefore points back to the previous increment. In **State changes**, clicking the field selects the effect that made that particular change. You can also follow linked values in **Store**, **Time travel** and the state snapshots.

**Write history** shows the store path, message and change. **Previous write** and **Next write** step through recorded changes to that path, including multiple effects from the same message. These buttons leave the application state alone. Press **Esc** to exit isolation.

The panel builds the history from development observations in the recording. It follows actual child slices, including keyed rows, and uses the latest edit inside an object for a read of that object. Derived state with no known store path, an incomplete diff or a DevTools undo may leave a field without a verified writer. A missing link can also mean the value was present at startup or its last write has left the recording.

## State history and rendering

The development trace records the before and after values for each observed
effect and the final state of a message. Recording never asks the application
to repaint. To update the page during time travel, set `onRestore: "paint"`
in the agent options. Undo, redo and restore then request one store reply
with the previous and restored snapshots. Use a message ID your application
handles, such as `"counter.paint"` for a child. This also keeps redo from
repeating the original success handler when that handler performs other work.

## Explore the panel

| View | What you can do |
| --- | --- |
| Flow | Pan, zoom, fit, fold branches and enter fullscreen. Blue shows messages moving down the tree. Green shows effects returning through parents to plugins. Click any node to inspect it. |
| Causality | Trace inputs, messages and replies. Select **Isolate flow** to highlight one path, or **Pick element** to find the effects behind a DOM element. |
| Console | Filter messages and effects by text, component or plugin. Compare synchronous handler duration with HTTP round-trip time. Select **Show in flow** to locate the same call on the canvas. |
| Store | Inspect the current state or a component's keyed slice and review store history. |
| Time travel | Compare values around a recorded message. **In Live mode, choosing a history entry or using Undo and Redo changes the actual app store.** A redo can trigger the original success handler. This cannot undo network requests or other external work. |
| Application | Browse the component tree, keyed instances, observed inputs and outputs, messages, effects and changes. Pure function roots work too. The graph shows boundaries exposed through Pavlus composition. |

In Flow, drag the timeline to seek, use ← and → to step, or press Space on the canvas to play and pause. **Follow live** resumes tracking the newest message. On narrow panels, the two buttons beside the view title open the list and inspector.

## Save a trace

**Export trace** saves the selected app as JSON. Edit the comma-separated field names to mask before download. Matching is case-insensitive. Review the file before sharing it. URLs, free text, unlisted fields and message identifiers may still contain private information. Copy JSON copies the displayed data directly.

**Open trace** loads a recording locally. Example and Offline modes only navigate snapshots. Playback never reruns recorded effects. **Rescan** returns to the inspected page or reloads the example in the standalone preview.

The agent retains 3,000 recent events and sends up to 1,500 on connection. The panel retains up to 1,500 messages per app. Large snapshots and deeply nested values can be omitted. An older cause may fall outside the recording. Trace files are limited to 32 MB.

## Develop the panel

- [application/app.ts](application/app.ts) maps a message and state to effects. [panel.pavlus](application/panel.pavlus) and [present.ts](application/present.ts) render the workspace through the Pavlus DOM plugin.
- [recording.ts](application/recording.ts) converts agent events to playback frames, links causes, and reads and writes trace files.
- [graph.ts](application/graph.ts) produces the SVG tree. [camera.ts](application/camera.ts) handles gestures, resizing and animation. [bridge.ts](application/bridge.ts) owns the extension connection and file I/O.
- [build.mjs](build.mjs) compiles the template, builds the browser bundle and syncs shared files to Firefox. Edit the sources under `application/`. The browser-specific manifests and extension entry points stay in their respective folders.

Run `npm run debug:test` for type checking, agent and recording tests, and an unpacked extension test in isolated Chromium. The browser test uses a local [counter app](tests/fixture.ts) and requires Playwright Chromium (`npx playwright install chromium`).
