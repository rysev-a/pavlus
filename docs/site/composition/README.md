# Capture and bubbling

From the workspace root, run `npm run docs:dev` and open
[the diagram](http://localhost:5198/docs/composition/). Pick a card, then choose a scenario.

| Scenario | What to follow |
| --- | --- |
| Save card | The HTTP and store effects travel through both parents. Two paints show the pending and final status. |
| Rename locally | A store write and a single text patch suffice. |
| Failed save | A simulated 503 returns to the card's local `failed` handler. |
| Late reply after removal | A reply addressed to an absent card stops at the board. |

Press **Play** or use the slider. Select a message, a diagram block or a
plugin to jump directly to it. The inspector shows the real input, state,
returned effects, templates and source at each boundary. The final DOM is
checked against the store.

The [templates](app/views.ts) compile to nested views. The [handlers](app/modules.ts)
use `namespace` for addresses, state and DOM scopes. A parent uses `mapEffects`
to add URL and request ID prefixes. The [trace](app/trace.ts) runs the app
in a detached DOM and records the result for replay. The actual HTTP plugin
receives a local `fetch` implementation. No server or network is required.

See the [frontend guide](../../../framework/docs/frontend-guide.md) for the
step-by-step transformation and the [compiler example](../compiler/README.md)
for list ordering. Run the tests and browser checks from the workspace root
with Playwright's Chromium installed.

```sh
npm run docs:test
```
