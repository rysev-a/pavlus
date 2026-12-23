# Live pages

Use this experimental mode when the server owns the page model. The same
template compiler runs on the server. The browser needs a Pavlus application
loop, WebSocket transport, event delegation, history and a DOM patch handler.
[Orbit](../../../../applications/orbit/README.md) is the runnable example.

## Render and bind

1. Compile a trusted local template. Save the view and model for this connection.
2. Write `toHtml(view.render(model), { live: true })` inside a named container.
   Include a fingerprint of all the initial regions in `<html data-version="…">`.
   Plain links work before the socket opens.
3. Bundle `import { startLive } from "@pavlus/client/live"` and call `startLive()`.
   It opens `/live` and sends `{ id: "join", url, version }`. A matching server
   fingerprint allows a `{ ready: true, blocks: [] }` reply. The existing document
   stays in place. Otherwise return HTML for the necessary slots.
4. Links send `{ id: "navigate", url }`. History traversal also sets `pop: true`.
   `@click=like(post.id)` sends an event with `event: "like"` and `key: post.id`.
   Forms with `@submit.prevent=publish` also send `values` and a numeric `seq`.
   Set `ack` to the sequence in the reply and `reset: true` after a successful
   submission if the form should clear. New edits are preserved.
5. Apply the server's state change, then use
   `livePatches(view.diff(previous, next))` from `@pavlus/client/ssr`. Send the
   operations to the corresponding region. A new template gets a full region.

```ts
const blocks = [{ slot: "page", patches: livePatches(view.diff(prev, next)) }];
return [wsEffector.send({ blocks, title: "Feed" }, connId)];
```

Every frame carries an array of blocks. Each addresses one DOM container by
its element ID. It contains either `html` or `patches`. See [the frame type](mod.ts)
and the [server serializer](../ssr/mod.ts). Treat frames as trusted server
output. Validate all incoming IDs, arguments, URLs and access rights on the
server. Avoid client-provided component names or module URLs. Live templates
currently support clicks, ordinary same-origin links and string form fields.
Use a dedicated plugin to handle files. Keep scripts, styles and raw text
elements outside dynamically patched content.

## Late loading

`startLive` accepts an optional map of names to asynchronous module imports.
A frame with a `plugins` array declares the whole active set. Each name selects
a local import. The runtime calls `app.use(name, module.default())` once per
activation and sends a `paint` effect to that key on each active update. Removing a name or disconnecting disposes
the instance. A frame with no `plugins` field leaves the set alone.

Navigation invalidates pending activations immediately. A download that finishes
after the user leaves can fill the import cache. Revisiting creates a fresh
instance from the cached module. Each plugin owns its listeners and requests.
Create an `AbortController` per instance and call `controller.abort()` in
`dispose()`. Check the signal before dispatching an asynchronous result.

```ts
const app = startLive({ viewer: () => import("./viewer.ts") });
// The server can now send { blocks: [...], plugins: ["viewer"] }.
```

On either side of the network, `attachChild` from `@pavlus/client` adds a
message handler to a component instance. Use the existing child options
for state selection and effect scoping. The parent's view controls placement.

```ts
const { default: editor } = await import("./editor.ts");
const detach = attachChild(parent, "editor", { component: editor, key: "draft" });
app.dispatch({ id: "editor.open" });
detach();
```

`attachChild` works after a dispatch has cached the parent's routing plan.
It checks names against existing children and routes. Resolve imports during
setup or inside a plugin so synchronous handlers remain pure.
