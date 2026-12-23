# Stockroom

A working inventory application and a repeatable Pavlus benchmark. The development app starts with 100,000 products in PostgreSQL 17. Search by name or SKU, filter by category and stock, change the page size, create a product, then click any product to receive or dispatch stock. The Movements tab shows the last 50 ledger entries.

[Interactive performance report](./public/performance.html) · [Raw measurements](./bench/results.json)

## Run the application

Use Node.js 24 and Docker with Compose. Run these commands from the workspace root.

```sh
npm install
npm run dev -w stockroom
```

Open [Stockroom](http://127.0.0.1:5199/) or the [performance report](http://127.0.0.1:5199/performance.html). The API chooses a free loopback port and Vite proxies `/api`. The development database listens on `127.0.0.1:54349`. Stop Vite with Ctrl+C, then use `npm run db:down -w stockroom` to stop PostgreSQL. The named volume preserves your changes.

This example is for local development. It has no login, tenant boundary or deployment configuration.

## Try the component Playground

Run `npm run debug:build` at the repository root after changing DevTools. With Stockroom running, open [the docked panel](http://127.0.0.1:5199/debug.html). The initial inventory and summary requests each show a separate chain in Causality. Select a server query to inspect its operation and table.

1. Click **Add product**, enter a name and leave the live form open.
2. Click **Playground** in DevTools. Choose the most recent **editor / changed.name** call.
3. Edit the name and price inside the preview and click **Create product** there. The real form and database stay unchanged.
4. Expand the **save** turn to inspect the proposed POST and **Export test**. The default import works when the test is saved next to `frontend/editor.ts`.
5. Enter `{"status":409,"data":{"error":"Out of stock"}}` as the reply payload and choose **onError → failed**. Inspect the error in the preview, then reset.

Run `node applications/stockroom/tests/playground.mjs` from the repository root with Stockroom running to verify this flow in Chromium. The check blocks unexpected write requests.

## Check the templates

Run `npm run typecheck -w stockroom` to regenerate the two template declarations
and check their bindings with TypeScript. Vite also updates each declaration
when it compiles the corresponding view. The [inventory contract](frontend/app.contract.ts)
uses the result of `display`. The [editor contract](frontend/editor.contract.ts)
uses `draft` and includes the two messages handled by the parent.

[Inventory](frontend/app.ts) implements the generated `Handlers<Row, State>`.
Its Add button sends a bare click and each product sends `edit(row.id)`.
Binding the ID keeps the handler stable when a row's name changes. The
[editor](frontend/editor.ts) derives the `field` message from the template, so
TypeScript checks both `input` for quantity and `change` for movement direction.

## Find the write behind a quantity

Open [Stockroom with the local DevTools panel](http://127.0.0.1:5199/debug.html). The development server loads the panel from the workspace. Run `npm run debug:build` after editing DevTools and refresh the page.

1. Pick a product, select **Dispatch** and change **Quantity** twice. Set the last quantity higher than the stock on hand, enter a reason and click **Save adjustment**. The editor rejects the adjustment before it reaches the API.
2. In **Flow**, select `editor.save`, then click the **Editor** node. Click `quantity` under **State reads**.
3. Follow the highlighted input through `editor.field` and `store.update`. Use **Previous write** and **Next write** to compare the edits. The quantity in the form stays the same.

Choose **Generate test** while the write is isolated. Select the `Editor` class
and set the module path to `../frontend/editor.ts` when saving into `tests/`.
Run `npm test -w stockroom` to replay the handler.

With the development server running, run `node applications/stockroom/tests/devtools.mjs`
from the workspace root. This Chromium check blocks inventory writes, downloads
two isolated tests for `editor.field` and `editor.save`, runs them in a temporary
directory, checks their types and removes the fixtures.

## Trace a stock adjustment

Open [Stockroom with DevTools](http://127.0.0.1:5199/?debug) and select **Pavlus** in your browser's developer tools. Only the development server enables the agent with `?debug`. The agent keeps up to 50 store changes and exposes local state to the page.

1. Search for `keyboard`. Follow `search` through the timer to `applySearch`, then inspect the HTTP response that triggers `listed`.
2. Select a product, choose **Receive**, enter a quantity and a reason, then click **Save adjustment**. This writes to the local PostgreSQL database.
3. Select `editor.saved` and choose **Isolate flow**. Follow the submit event through `editor.save`, the HTTP request and the parent handler that refreshes the list. Open **Movements** to see the saved entry. DevTools undo only affects browser state.

## Read the code

| File | What to follow |
| --- | --- |
| [Inventory](./frontend/app.ts) | A `Component` turns filter, search and pagination messages into effects. Reusing the request ID cancels stale reads. |
| [Inventory template](./frontend/app.pavlus) | A compiled loop keys product rows by ID. Choose 1,000 or 10,000 rows to mount that many real buttons. |
| [Editor](./frontend/editor.ts) | A child edits a scoped draft. A successful write emits a local `changed.<field>` message that `"changed.*"` turns into DOM patches. The parent handles `editor.saved` after the HTTP response. |
| [API](./backend/app.ts) | A pure function maps HTTP and PostgreSQL messages to query and reply effects. The stock update and ledger insert commit together. |
| [Schema](./backend/schema.sql) | Deterministic products, stock balance constraints and per-product movement history. |
| [Startup](./backend/server.ts) | Pavlus HTTP and PostgreSQL plugins, with a 12-connection pool. |

The editor sends a signed quantity. PostgreSQL adds it to the latest balance and refuses updates outside 0–1,000,000 units. Concurrent orders cannot spend the same unit twice. Prices are integer cents. A repeated POST is a new transaction, so check the ledger before retrying an ambiguous network failure.

## Inspect handler dependencies

Run `PAVLUS_REPORT=1 npm run build` here to print the local reads and writes
of Inventory and Editor during compilation. For example, Inventory.listed
reads `limit` and writes `loading`, `more` and `rows`. Editor.field chooses
a key at runtime, shown as `*`. The report stays in the build console.

The editor passes the store reply's `changes` to the compiled template.
Editing quantity can update the input and clear a validation error while
skipping unrelated fields. The parent imports that same view through
`editor.ts`. Inventory uses a custom `display` projection and compares its
derived snapshots.

## Run the benchmark

Install the workspace's Chromium build once if needed. The short check exercises all workloads, the browser workflow and the stock race. The full command also regenerates the JSON and HTML report.

```sh
npx playwright install chromium
npm test -w stockroom
npm run bench -w stockroom -- --quick
npm run bench -w stockroom
```

The full run takes about three minutes. It starts a **separate disposable PostgreSQL container**, ignores `DATABASE_URL`, binds services to loopback and stops the container at exit. No running development instance is required. Only the bench build includes the browser instrumentation.

### Server methodology

The [load generator](./bench/worker.ts) is a separate Node process using keep-alive HTTP sockets. Each connection waits for its response before sending another request. A trial warms up for one second, issues requests for five seconds and drains outstanding work. Timing includes parsing and validating the response body. Throughput counts successful measured requests divided by the elapsed time including drain. The benchmark fails on errors.

| Workload | Request |
| --- | --- |
| Node HTTP | Minimal native `node:http` handler returning `{"ok":true}`. |
| Pavlus JSON | Same body through routing, request tracking and the HTTP plugin. |
| Product lookup | `GET /api/products/:id`, an indexed read against the 100,000 products. |
| Mixed | 80% lookups, 15% list queries and 5% atomic receipts. List queries fetch 25 rows plus one lookahead row for pagination. |

Connections step through 1, 16, 64 and 128. Mixed traffic runs three times with the middle sweep reversed. The detailed table chooses the trial with the median throughput at each level, keeping latency percentiles from that same trial. The report also shows all mixed throughput and p95 ranges. The [runner](./bench/api.ts) verifies cumulative writes, including warm-up, against both total stock and the ledger after each mixed trial. The separate overselling test attempts 32 shipments against five units and verifies all replies and the final balance.

### Browser methodology

[Chromium](./bench/browser.ts) loads a production-optimized Vite build at 1366 × 900. Each page size is loaded once through the actual API. The [probe](./bench/instrument.ts) copies the array, shares unchanged row objects, edits the second product's name and optionally moves the last row to the front. Each sample begins on an animation frame. Setup uses five warm-ups, followed by 40 timed updates per case.

- **DOM** includes array preparation, the real store write, message dispatch, generated template diff and DOM operations.
- **With layout** adds a geometry read that forces pending style and layout work. Neither time includes screen paint.
- After each sample, the probe checks the patch sequence and DOM node identity, then restores the list outside the timer.
- A separate workflow creates a product, adjusts it, reloads the page, searches, filters and verifies its movement on a narrow viewport.

### Interpretation

These measurements describe one local machine with a colocated client, Node server, Docker database and a warm working set. Connection counts measure concurrent requests. One person can issue more than one request. The generator can itself limit throughput. The mixed test excludes search, sorting by non-indexed columns and the aggregate dashboard query. Longer runs on separate hosts with a production traffic mix are needed for capacity planning.
