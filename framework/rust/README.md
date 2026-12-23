# Pavlus templates in Rust

The [four-app example](../../applications/wasm-suite/README.md) compiles its views twice. The native executable renders the initial HTML. A WebAssembly module renders the same tree and computes patches in the browser. [pavlus-live](live/README.md) supports static HTTP files, hybrid HTTP files with live socket updates, and WebSocket delivery of both modules and updates.

## Follow one update

A topic contains replies that can move, change or disappear. The key identifies a reply among siblings. A patch uses its position in the current tree.

~~~pavlus
section.thread
  for reply in replies key reply.id
    article(class:accepted=reply.accepted)
      p {reply.body}
      button(@click=vote(reply.id)) Helpful
~~~

1. [The compiler](compiler/src/lib.rs) reads the indentation and bindings at build time. `compile(source)` returns Rust source for one view. `compile_bundle(entry, &sources)` takes a map of local file stems to source strings and generates a registry with a single entry view. See [the build script](../../applications/wasm-suite/views/build.rs).
2. The native server calls `render(&model)` and serializes the nodes with `pavlus_runtime::html`. It includes a safely escaped snapshot of the view model in the document.
3. On the first visit, the loader checks the SHA-256 of each incoming JavaScript and Wasm file against the page. Wasm renders from that same snapshot. The host keeps the original DOM when the structures agree.
4. Clicking **Helpful** sends a message and the reply key. A Rust handler returns a save effect. When the transaction finishes, the server refreshes connected views and sends each viewer the changes to their own model.
5. The host applies those changes to the model and calls the Wasm `diff` export. Wasm compares supported keyed lists directly and uses tree comparison for other templates. The browser applies the resulting DOM operations in order.

## Moving a row and changing text

[The component test](fixtures/src/lib.rs) starts with 1,000 items. It moves the last row to the front and edits the label at the new index 2. The complete result is two operations.

~~~json
[
  ["list", [0], [], [[999, 0]]],
  ["text", [0, 2], "Changed"]
]
~~~

`[0]` addresses the list under the application root. The host takes a snapshot of its child elements, removes the specified old indices, then inserts or moves elements before anchors in that snapshot. Here it moves old element 999 before old element 0. The second operation addresses the updated order. No generated DOM ID is required. Public reply IDs in Nodum are ordinary URL anchors.

[The runtime](runtime/src/lib.rs) checks aligned keys in one pass. A structural change uses ordered maps and a longest increasing subsequence, taking O(n log n) for the sibling group. Duplicate keys during a structural change fall back to replacing that group. Always supply unique stable keys. The current implementation rebuilds the next tree and visits unchanged rows. Two DOM patches still require work proportional to the input.

## Components and events

~~~pavlus
import Row from "./row.pavlus"

ul
  for item in rows key item.id
    +Row#card(key=item.id ...item selected=item.active)
~~~

The loop key preserves row identity. The optional key on the child also scopes its events. A child binding `@click=open(id)` for item 7 becomes `card.7.open` with argument 7. A handler decides how to route the message. A child receives the declared props, with later values overriding earlier spreads.

`+{panel}#body(...data)` uses the registered view named by `panel`. `+outlet` reads `{"outlet":{"view":"page","name":"details","state":{}}}`. Unknown views and cycles yield no nodes. Templates are trusted build inputs. User-provided text remains data. The registry cannot fetch arbitrary code.

## Wasm host interface

The [export macro](runtime/src/lib.rs) keeps the last tree inside each module instance. Each call accepts a complete JSON view model, even when the network sent just one new reply.

| Export | Host operation |
| --- | --- |
| `memory` | Access the module's linear memory |
| `reserve(n)` | Write n UTF-8 bytes at the returned pointer |
| `render()` | Build and remember the initial tree, returning the HTML byte length |
| `diff()` | Compare with the last tree and advance it, returning the JSON byte length |
| `result()` | Read that many bytes from this address before the next call |

Read `memory.buffer` again after calls that may grow memory. The [DOM plugin](live/browser/dom.js) implements this interface. The [live runtime](live/README.md) manages the active screen and plugins. The compiled module needs no imports.

## Verification and limits

~~~sh
cd framework/rust
cargo test --locked
node --test live/tests/core.mjs
cargo clippy --locked --all-targets -- -D warnings
~~~

The [fixture crate](fixtures/build.rs) builds the shared compiler examples as Rust, providing test child views for imported components. Tests cover generated output, component event prefixes, keyed moves, nested table paths, outlets and escaping. This is an experimental backend with its own JSON model and DOM operation format. The existing TypeScript runtime remains independent. Templates support property paths, interpolation, class toggles, conditions, `match` on JSON values, loops, registered embeds and outlets. Arbitrary JS expressions, recursive views and dynamic JavaScript components are outside this subset. The example browser adapter handles click and submit bindings. Additional DOM events need host support.

### Rust store plugins in the browser

For a single root list like this one, the compiler generates a typed snapshot
and direct positional updates.

~~~pavlus
ul
  for product in products key product.sku
    li {product.title}
~~~

The same shape works with `ol`. The list field, key and text must be simple
properties. Extra attributes, children or sibling nodes select the generic
tree renderer. Native SSR and the existing node APIs remain available.

For a new snapshot, use `prepare(decode_model(bytes))` and compare with
`snapshot_diff(&previous, &next)`. The generated code projects fields and
uses the shared keyed move planner. For known commands, call
`apply(&mut rows, change)` and apply the returned patch before the next
command. The [keyed runtime](runtime/src/keyed.rs) accepts Edit, Move,
Insert and Remove. Positions refer to the current order. A move destination
is the final index. Editing one row takes constant time in the row count.
Moves shift the affected span, and insertion checks for duplicate keys.

For local commands, the store and compiled view can
live in one Wasm instance. Register a [Wasm plugin](live/browser/wasm-plugin.js)
with `app.use(wasmPlugin(name, compiledModule, bind), context)`. The binding
receives the normal plugin context and returns `imports`, optional
`init(exports)`, `handle(exports, effect, context)` and optional
`dispose(exports)`. Each registration creates a new instance. Use the
removal function returned by `app.use` to release it and clean up host resources.

The [rows example](../../docs/site/static-rust/src/rows.rs) seeds one model
from JSON. The benchmark sends move and edit positions plus the new name as UTF-8. Rust returns just the requested changes.
The [host binding](../../docs/benchmarks/store-plugin.js) supplies synchronous
imports for moving, inserting, removing and editing rows. Use the standard
snapshot path when the input is a complete replacement from JavaScript.

Run `node store-plugin.mjs` in `docs/benchmarks` for the comparison.
