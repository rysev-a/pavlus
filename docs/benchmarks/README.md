# DOM update benchmarks

The [performance page](../site/performance.html) compares Angular, Pavlus,
React, Solid, Svelte and Vue in one sortable table. It opens on median
snapshot times in milliseconds, sorted by editing one row in a list of 100,000.
Switch to [Dashboard](../site/performance.html#dashboard) to compare the
same frameworks on a fixed set of metrics, a chart and a conditional alert.
Each speedup divides the snapshot median by the targeted median for the same
implementation, operation and size in [results.json](results.json) or
[dashboard.json](dashboard.json).
For example, 2× means the targeted update took half as long. The neutral
color covers ratios from 0.95 to 1.05. Sorts use the recorded values before
display rounding. Choose **Snapshot** or **Targeted** for median milliseconds.

**Fresh arrays** uses [snapshots.json](snapshots.json) separately because
even unchanged records are new objects. It includes a separate row for the
Pavlus TypeScript worker. The [Rust guide](../site/rust.html#frameworks)
also includes the Wasm results for the main thread and worker.

From the Pavlus workspace root, use Node.js 24 and npm.

~~~sh
npm ci
npx playwright install chromium
cd docs/benchmarks
npm ci
npm test
~~~

Use `npm test -- --record` to replace `results.json` after all three sizes pass.
Then run `npm run docs:build` from the workspace root. Keep the environment and
the versions with the results. Compare runs on the same machine and browser.

## Dashboard updates

After installing the dependencies above, run `npm run dashboard` in
`docs/benchmarks`. Add `-- --record` to replace only `dashboard.json` after
the entire run passes. Rebuild the site with `npm run docs:build` at the root.

The [dashboard runner](dashboard.mjs) measures a day of API traffic with
24 hourly, 96 quarter-hourly or 1,440 one-minute bars. The interactive example
uses the same [data generator](dashboard/model.js) and
[Pavlus template](dashboard/dashboard.pavlus). Its buttons demonstrate the
updates. They leave the recorded measurements unchanged.

| Action | What changes in one commit |
| --- | --- |
| One metric | The online user count |
| Live tick | The request count and the height of the last bar |
| Alert | The error count and the presence of a warning |
| Full refresh | All four metrics and the entire series, preserving bar keys |

Snapshot inputs are complete models with unchanged objects shared by reference.
Targeted inputs are commands. Angular, React and Vue apply an immutable reducer
inside the timer. React memoizes the chart and Vue passes it a series prop.
Pavlus commits store effects together, Solid batches store writes and Svelte
updates reactive state. A full refresh supplies a new model in both modes.

The runner uses production bundles in isolated Chromium pages. For each
operation, five warmup rounds precede 15 measured rounds of 31 sequential
updates. The reported time is the median of the per-round means, in milliseconds
per update. Each update completes before the next starts. Timing covers
framework work through DOM mutation. It excludes input preparation, mounting,
verification, layout and paint. The runner checks the four values, every
bar height, alert presence and DOM node identity after each warmup update
and measured round. Small timing differences can vary from run to run.

## Keyed list updates

[The runner](run.mjs) bundles each adapter with production flags and opens
an isolated page in headless Chromium. Each implementation mounts an empty
list before timing. A round inserts the selected number of keyed rows, edits the middle name
11 times, moves the last row to the front, then clears the list.

| Rows | Warmups | Measured rounds |
| ---: | ---: | ---: |
| 1,000 | 10 | 40 |
| 10,000 | 4 | 15 |
| 100,000 | 2 | 7 |

The largest test can take several minutes. Each size runs six frameworks
in both modes and a [vanilla JavaScript baseline](vanilla.js). The baseline
runs the same insert, edit and move sequence on a `ul` with one text node
per `li`. Only its clear time is reported. The cached list element receives
a single `replaceChildren()` call through the same timed adapter harness.
Pavlus TS includes store dispatch, diff, listener scope retirement and the DOM call.
The two tests use separate pages, so their difference is a noisy estimate
of overhead.

- **Snapshot** receives prepared arrays with shared unchanged records.
- **Targeted** receives insert, edit, move and clear commands. An edit
  carries just an index and a name. The Angular, React and Vue adapters
  use [immutable updates](commands.js) inside the timed interval. Solid
  writes a store field, Svelte mutates a reactive row and Pavlus passes
  the store write path or the source and destination of a move to the compiled diff.
  Insert and clear measure whole-list replacement in both modes.

For an optional Rust comparison, install the `wasm32-unknown-unknown` target
with rustup and run `npm test -- --wasm`. The performance page always shows
the JavaScript adapters even when the saved run includes Wasm.
The Wasm module is compiled and instantiated before timing. The snapshot
adapter sends all rows as UTF-8 JSON, including encoding and decoding in the
timer. The targeted adapter loads the batch as JSON during insert, then sends
indices and edited text directly. Clear drops the retained rows and calls
`replaceChildren()` on the existing list. Both paths use the same Rust template
and the Pavlus dispatch loop. No server or WebSocket is needed.

Vite uses its production flag automatically. When calling the compiler
directly, as this runner does, pass `{ production: true }` to
`compileTemplate` or `compileToView` for the same shortcut. Only an empty
next list that owns all the children of its parent can bypass reading
the discarded keys. Development builds validate those keys. New keys are
still checked in both modes.

The runner checks count, order, text and surviving node identity after
each phase outside the timer. Warmups verify every individual edit.
Measured edits each commit separately, with one timer around the group
to reduce clock quantization. The edit column reports the median of
the per-round means. Other columns report median single-operation times.

The timer covers the adapter call through its DOM commit. All work runs
inside the page. A Playwright round trip, creating the input, compiling the
view, setting up the app, layout and screen paint are outside this interval.
Results are median milliseconds for each operation after warmup. There is
no pass threshold for timings. Tiny differences are sensitive to noise.

| Adapter | Update path |
| --- | --- |
| [Angular](angular.js) | Production JIT, standalone component, `@for` with `track row.id` and explicit change detection |
| [Pavlus Wasm](wasm.js) (optional) | Rust [store plugin](../site/static-rust/src/rows.rs), compiled keyed view and browser DOM binding |
| [Pavlus TS](pavlus.js) | Store message, compiled [view](rows.pavlus) diff and DOM plugin |
| [React](react.jsx) | Conditional `Rows` component, keyed JSX children and `flushSync` |
| [Solid](solid.jsx) | `For`, reconciliation by ID or a direct store write |
| [Svelte](List.svelte) | Compiled keyed each block, raw or reactive state and `flushSync` |
| [Vue](vue.js) | Render function with keyed children, shallow ref and `nextTick` |

### React placement costs

The empty `ul` stays mounted. Rendering one `Rows` component when the list
fills lets React place its subtree as a unit. Mapping the rows directly
under the existing `ul` instead marks each new child for placement.
In a separate diagnostic run with React DOM 19.3.1, counting sibling
advances inside `getHostSibling` for 10,000 inserts gave 49,995,000 with
the direct map and zero with `Rows`. Timed runs use unmodified React.

The move is still directional. For the last-to-first rotation, React
keeps the last key in place and marks the other 9,999 rows for placement.
Finding the next stable sibling took 49,985,001 advances. The inverse
rotation marked one row and took zero advances. Both rotations preserve
the elements. Changing keys or remounting the list would fail the identity
check.

The numbers describe these implementations and this update pattern. Startup,
interaction latency, memory, alternative state models and other workloads need
separate experiments.

## Fresh snapshots on the Rust page

From this directory, run `npm run snapshots -- --record` with the Rust
`wasm32-unknown-unknown` target installed. This writes `snapshots.json` only
after every adapter passes. Rebuild the docs with `npm run docs:build` at
the workspace root. The live comparison needs only the static docs assets.

The [snapshot runner](snapshots.mjs) and the [interactive benchmark](../site/frontend/snapshot-bench.ts)
use the same [input generator](../site/frontend/snapshot-data.ts). Each update
starts with newly allocated records. No adapter receives a list of changes.
This differs from the shared records in the performance page's snapshot test.
The forward move puts the last row first and renames row 2. The reverse
move restores the original order and name. Edit-only alternates that name
in place and unchanged sends equal data in new objects.

The live comparison ends when patches are available. The TypeScript main
thread reads objects directly. Both workers receive transferred UTF-8 JSON
buffers. TypeScript parses those bytes in the worker. Wasm decodes JSON
inside its view. Each worker retains its own prior state. The browser
compares equivalent operations after timing, accounting for the difference
between a text node path and the Wasm path to its parent.

The recorded comparison includes DOM mutation. The Pavlus adapters use the
compiled views and DOM plugins directly. Angular, React, Solid, Svelte and Vue
use the same production main-thread adapters as the keyed list benchmark.
The initial mount and input preparation are outside the timer. Serialization,
worker messages, diffing and applying edits are inside. After each update
the runner checks every li against the original node for its key and the
expected name. It does not force layout or wait for paint.

Each size runs two warm-ups and six measured updates per scenario. The
combined move median averages the middle two of six observations. When
movement costs differ greatly, that value may be unrepresentative of either
direction. Use the separate three-sample directional medians to interpret it.

### Profiling snapshot updates in Wasm

Run `node profile-wasm.mjs` here to time each stage in Chromium. This builds
the same speed-optimized snapshot profile as the guide with an additional
timestamp import. The normal module needs no imports. Each size uses four
warm-ups and ten measured updates alternating move + edit and its reverse.
The input column covers JSON.stringify, UTF-8 encoding, the memory copy and
Rust JSON decoding. Prepare projects decoded fields into keyed rows. Diff compares them with the
previous rows. Cleanup includes releasing the previous snapshot. No DOM
work is timed. Each median is independent, so columns need not sum to total.
A zero means the duration was below the timer's resolution for the median.

### Wasm store plugin

Run `node store-plugin.mjs --record` to update the Rust guide comparison.
Both paths use the same compiled module, template, Pavlus dispatch loop and
DOM patcher. One applies commands in JavaScript and serializes the whole
model into Wasm. The other keeps typed rows in Rust, applies known operations directly and uses typed DOM imports.
The two mounted lists alternate execution order every pair of updates.
Timing covers dispatch through synchronous DOM mutation, excluding mounting,
layout, paint and verification. Every iteration checks text, order and node
identity, including a Unicode rename during warm-up.

### Explicit DOM commits

Run `node commit.mjs` to compare a store success message per write with
a single `dom.commit` at the end of the handler. The `commit` column uses
runtime route setup and `compiled` uses the build-time handler switch.
Timing starts after mount, so setup savings are excluded. All three keep the
default history and use the same keyed template. A message writes one or
four consecutive values to the same middle row. This models a case where
only the final value needs to be visible. The script alternates execution
order, checks the final text and original element, and reports median
microseconds per message across 20 batches of 500 after four warm-ups.
Layout and paint are excluded. This experiment is separate from the
keyed list comparison.

### Field-specific updates

Run `node fields.mjs` to compare identical compiled handler plans with
ordinary and field-specialized templates. Each edit writes `form.f0` in
a shared immutable form with 8, 32 or 128 inputs. Both variants use the
same store, commit and DOM plugin. Timing includes dispatch through DOM
mutation and excludes mounting, layout and paint. The script alternates
order, discards four warm-up batches and reports the median of 20 batches
of 500 edits. After each batch it verifies every value and node identity.
