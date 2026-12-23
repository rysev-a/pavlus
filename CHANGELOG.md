# Pavlus 0.0.1

[Explore Pavlus](https://pavlus.dev/) · [Build an application](https://pavlus.dev/docs/development/) · [Try DevTools](https://pavlus.dev/docs/devtools/)

This release starts a new version sequence with a single commit on main. Earlier releases remain available under their original tags.

- Follow a message from plugin initialization through the queue to the application. Core plugins can supply data through `injectMessage`.
- Use the client and server hosts for component routing, cancellation and tracing.
- Create a frontend, backend or full-stack project with `npx pavlus new` after running `npm ci` in the checkout.
- Explore the English and Russian guides, interactive examples and UI kit at pavlus.dev.

The Chrome and Firefox archives are developer builds. The release includes the DevTools source and SHA256SUMS.

# Pavlus 3.2.0

[Explore the UI kit](https://pavlus.dev/ui-kit/) · [Start a guide](https://pavlus.dev/docs/guides/) · [Try DevTools](https://pavlus.dev/docs/devtools/)

- The new UI kit includes 12 elements, 5 blocks and 2 page templates. Choose English, Russian or Spanish in the header. Each preview includes highlighted source and a ZIP with labels in the selected language.
- The documentation now separates hands-on guides from reference material. Build Orbit step by step and explore the compiler, data flow and performance examples.
- The TypeScript client generates template contracts for props and event handlers. The core improves plugin lifecycle and scoped cleanup.
- Pavlus DevTools 2.2.0 adds state write history and development tracing across the browser, server and PostgreSQL. Try the Stockroom and Orbit examples.

The Chrome and Firefox ZIPs are developer builds. The source archive and SHA256SUMS are attached for verification.

# Pavlus 3.1.0

[Try DevTools](https://pavlus.dev/docs/devtools/) · [Install for Chrome or Firefox](https://pavlus.dev/docs/devtools/#install) · [Run the Inventory example](https://github.com/rysev-a/pavlus/tree/release/3.1.0/applications/causality-example)

**Pavlus DevTools 2.1.0** lets you follow a single interaction across browser events, application messages, plugin effects and asynchronous replies.

- In **Causality**, select a card and choose **Isolate flow**. Parallel branches fade to 30% opacity. The diagram keeps its layout, zoom and pan. Click a faded card to switch paths or press **Esc** to exit.
- Use **Pick element** to find the effect that created or updated a DOM element and registered its listeners. Dashed links distinguish registrations from the events that fired later.
- **State reads** shows which fields each handler accessed. **State changes** compares values before and after each effect. The development agent records these observations in development builds. Set `trackState: false` to opt out when your code relies on external object identity.
- Plugins can pass optional input metadata to `ctx.dispatch`. The core keeps tracing separate from application messages. DOM, SVG, HTTP, WebSocket, router and timer plugins use this API.

Install the updated developer build and rebuild your app with the matching agent for the new trace details. In a checkout with Node.js 24, run `npm ci` and `npm run debug:example` to try the live Inventory demo.

# Pavlus 3.0.2

[Try DevTools](https://pavlus.dev/docs/devtools/) · [Install for Chrome or Firefox](https://pavlus.dev/docs/devtools/#install)

DevTools 2.0.2 includes the compact bottom dock and corrects the component arrows in the vertical tree. The browser test now checks for rendering errors as the panel switches between layouts. If you installed 2.0.1, replace it with the updated developer build.

# Pavlus 3.0.1

[Try DevTools](https://pavlus.dev/docs/devtools/) · [Install for Chrome or Firefox](https://pavlus.dev/docs/devtools/#install)

DevTools 2.0.1 fits a bottom dock. Wide, shallow panels show the component tree from left to right, with compact message rows and playback controls. Resize the dock during a trace to keep your selected component, inspector and playback position. The graph also follows the browser’s dark theme.

The example at 1280 × 320 now shows all six messages and fits the graph at 92% zoom, up from 22%. The agent and application APIs are unchanged.

# Pavlus 3.0.0

[Start here](https://pavlus.dev/) · [Framework map](https://pavlus.dev/docs/#framework) · [Interactive trace](https://pavlus.dev/docs/modules/)

## Upgrading from 2.2

**Child recipes now edit their own state.** A `store.update()` from card 7 edits its stored card. Keep root writes in a root handler and parent writes in a parent handler. Remove parent paths from child recipes.

~~~ts
// In the card, whose state is { title: string }
return [store.update<CardState>(draft => {
  draft.title = "Updated";
}, { onSuccess: "renamed" })];
~~~

For a board with keyed cards, the reply from card 7 reaches the board as `card.7.renamed`. Handle it there if the board owns a dirty flag.

~~~ts
// In the board component
"card.7.renamed"() {
  return [store.set("dirty", true)];
}
~~~

An unchanged draft produces no success reply. The board may also use a `"card.*"` handler and check the message ID for several cards. [Read the examples and tests](https://github.com/rysev-a/pavlus/blob/release/3.0.0/framework/docs/core-and-frontend.md).

## What changed

- Component lifetimes scope plugin work. Two keyed children can each use `save` and cancel independently. HTTP supports latest, first, parallel, queue and debounce options.
- The TypeScript client validates keyed rows, preserves scoped replies and supports typed handlers, wildcard message IDs and late children. The dispatch loop clears pending replies on failure.
- The Rust compiler and runtime support native rendering and browser Wasm. Try static HTTP, hybrid delivery or live WebSocket modules in the [Rust guide](https://pavlus.dev/docs/rust/).
- [Docs](https://pavlus.dev/docs/) brings the interactive guide, compiler, composition, Node.js, data flow and source map together. The [UI kit](https://pavlus.dev/ui-kit/) includes searchable previews for 60 components.
- [Pavlus DevTools 2.0](https://pavlus.dev/docs/devtools/) traces component input, state and effects, links replies to their causes and supports offline playback. Use the Chrome or Firefox **developer build** below and follow the [local installation instructions](https://pavlus.dev/docs/devtools/#install). The source ZIP contains the panel build inputs. The GitHub source archives contain the full release.

This is a repository release. Install from the checkout with Node.js 24 and `npm ci`. The Rust examples require stable Rust and the `wasm32-unknown-unknown` target.
