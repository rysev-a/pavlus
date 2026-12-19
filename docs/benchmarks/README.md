# Keyed list benchmarks

The [performance page](../site/performance.html) renders the last recorded
[measurements](results.json) at build time. The docs site ships no benchmark
dependencies. Install these in this directory only.

From the Pavlus workspace root, use Node.js 24 and npm.

~~~sh
npm ci
npx playwright install chromium
cd docs/benchmarks
npm ci
npm test
~~~

Use `npm test -- --record` to replace `results.json` after all six checks pass.
Then run `npm run docs:build` from the workspace root. Keep the environment and
the versions with the results. Compare runs on the same machine and browser.

## What is timed

[The runner](run.mjs) bundles each adapter with production flags and opens
an isolated page in headless Chromium. Each implementation mounts an empty
list before timing. A round inserts 1,000 keyed rows, changes the middle
name by replacing one record, moves the last row to the front, then clears
the list. Each adapter receives a new array. Unchanged records keep their
references. The runner checks count, order, text and the identity of every
surviving `li` outside the timed interval.

The timer covers the adapter call through its DOM commit. All work runs
inside the page. A Playwright round trip, creating the input, compiling the
view, setting up the app, layout and screen paint are outside this interval.
Results are median milliseconds for each operation after warmup. There is
no pass threshold for timings. Tiny differences are sensitive to noise.

| Adapter | Update path |
| --- | --- |
| [Angular](angular.js) | Production JIT, standalone component, `@for` with `track row.id` and explicit change detection |
| [Pavlus](pavlus.js) | Store message, compiled [view](rows.pavlus) diff and DOM plugin |
| [React](react.jsx) | Keyed JSX list and `flushSync` |
| [Solid](solid.jsx) | Store reconciliation by ID and `For` |
| [Svelte](List.svelte) | Compiled keyed each block, raw state and `flushSync` |
| [Vue](vue.js) | Render function with keyed children, shallow ref and `nextTick` |

The numbers describe these implementations and this update pattern. Startup,
interaction latency, memory, alternative state models and other workloads need
separate experiments.
