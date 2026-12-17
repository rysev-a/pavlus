# Pavlus DevTools

Follow one message through an application, see how parents transform child effects, and trace asynchronous replies back to the effect that produced them.

[Try the interactive example](https://alexeirysev.dev/pavlus/docs/devtools/panel.html) · [Download and test the extension](https://alexeirysev.dev/pavlus/docs/devtools.html#install) · [Build and package](PUBLISHING.md)

## Debug in a bottom dock

In Chrome or Firefox, dock developer tools at the bottom of the browser and select **Pavlus**. At 600 pixels of panel height or less, the panel uses single-line message rows and a compact toolbar. Wide canvases place plugins on the left and expand components to the right. Messages enter the tree and effects return toward the plugins. A tall canvas shows the same trace from top to bottom.

Drag either divider to change the space for the canvas. The two pane buttons hide the message list or inspector. Use **Fit diagram** to restore automatic sizing after zooming or panning.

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

Wire the [agent](agent/pavlus-debug-agent.ts) into your development entry point. Adjust the import path for your application. This example assumes `root` is your application function or component and `plugins` contains its usual plugin instances.

```ts
import { createApp } from "@pavlus/client";
import { createPavlusDebug } from "../../../framework/debug-panel/agent/pavlus-debug-agent.ts";

const debug = createPavlusDebug({ name: "Board", app: root });
const watched = [...plugins, debug.plugin];
debug.watch(watched);
const app = createApp({ app: root, plugins: watched, onStep: debug.onStep });
```

Pass `debug.onStep` directly. Its opt-in trace flag asks the core to record each component boundary and connect plugin callbacks to the originating effect. Rebuild the inspected app with the matching core, client and agent for this detail. Existing two-argument observers keep their normal behavior. Each app on the page gets its own agent. Use `app.dispose()` when unmounting.

Keep the agent in development builds. It exposes application values and store controls to the inspected page via `window.postMessage`. If the panel is waiting, reload the page after installing the extension, then select **Rescan**. You can check `globalThis.__pavlusDebug` in the page console.

## Explore the panel

| View | What you can do |
| --- | --- |
| Flow | Pan, zoom, fit, fold branches and enter fullscreen. Blue shows messages moving down the tree. Green shows effects returning through parents to plugins. Click any node to inspect it. |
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
