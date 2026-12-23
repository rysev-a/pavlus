# Inventory

Run `npm run debug:example` at the repository root and open [the local example](http://127.0.0.1:5226/). Run `npm run debug:example:test` for a headless browser check on an ephemeral port.

Select **Edit product** to fetch product details, mount the editor, focus the field and start a timer. Choose `editor.mounted` in the panel, then **Causes**. Click the input node to see the button and follow the registration link back to `init`.

Once the timer fires, select `editor.mounted` and choose **Isolate flow**. Follow the line back through the HTTP response and click to `init`, then forward through the timer, `hint`, `paint` and `dom.update`. Click the faded `dom.focus` card to highlight that path on the same diagram. You can also switch paths with **Continue with** in the inspector. Try **Add stock**. The count changes while the isolated line stays in place. Press **Esc** to see all recorded activity.

Choose `loaded` and look under **Details**. **State reads** shows the name the handler used. **State changes** shows the old and new draft and category under `store.merge`. The next effect mounts the editor and leaves the store unchanged. Try saving a new name, then saving only spaces. Compare the fields read by the two `save` calls.

**Add stock** sends a command on a real loopback WebSocket. The server publishes the new count to the stock subscription. The panel links the incoming message to the subscription, independently of the outgoing command. Names live in the current tab and stock counts live for the current connection.

The pure handler is in [main.ts](main.ts). The [server](server.mjs) compiles both templates and serves the application and the same panel bundle used by the extensions. To customize your own plugins, see [the tracing API](../../framework/debug-panel/README.md#instrument-a-plugin).
