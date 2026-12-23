# Pavlus

Build an application as a function of **message and state**. Return effects for plugins to perform. Follow each reply through the same loop in the browser or on the server.

[Website](https://pavlus.dev/) · [Guides](https://pavlus.dev/docs/guides/) · [Documentation](https://pavlus.dev/docs/) · [UI kit](https://pavlus.dev/ui-kit/) · [DevTools](https://pavlus.dev/docs/devtools/) · [Releases](https://github.com/rysev-a/pavlus/releases)

~~~ts
import { storeEffector as store } from "@pavlus/client/plugins/store";

export function counter(message: { id: string }, state: { count: number }) {
  if (message.id === "increment") return [store.set("count", state.count + 1)];
  return [];
}
~~~

Call this function with `{ id: "increment" }` and `{ count: 2 }`. The result describes a write of `3`. You can assert that result in a unit test. At runtime the store plugin applies it. A compiled template compares snapshots and produces DOM patches.

[![Follow GET /projects to PostgreSQL and back](docs/diagrams/data-flow.svg)](https://pavlus.dev/docs/modules/)

## Run your first app

Use Node.js 24 and npm. The [quick start](docs/site/guides.html) builds a page counter from a three-line template.

~~~sh
git clone https://github.com/rysev-a/pavlus.git
cd pavlus
npm ci
npx pavlus new my-app --frontend
cd my-app
npm run dev
~~~

Open the address Vite prints and click **Read a page**. Edit `frontend/counter.pavlus` to change the button label.

Run `npx pavlus new` in the installed checkout for an interactive setup. You can also choose `--backend` for a JSON API or `--fullstack` for a browser and API on one server. The CLI installs dependencies and links to the framework packages in this checkout. Keep the checkout in place. See [CLI options](framework/client/README.md#create-an-app).

Next, build a [reading list](docs/site/guide.html), explore [composition](docs/site/composition/index.html) and [routing](docs/site/routing.html), then [serve a book from Node.js](docs/site/backend.html). See [Performance](docs/benchmarks/README.md) to compare keyed list updates.

## Choose a runtime

| Goal | Start with | Example |
| --- | --- | --- |
| Understand the TypeScript dispatch loop | [@pavlus/core](framework/core/src) | [Standalone handlers and tests](framework/docs/core-and-frontend.md) |
| Build a browser app | [@pavlus/client](framework/client) · [Plugins](framework/client/src/plugins) | [Reading list](docs/site/examples/reading-list) |
| Add a Node.js server | [@pavlus/server](framework/server) · [Plugins](framework/server/src/plugins) | [Projects and PostgreSQL](applications/flow-example) |
| Serve HTML with Rust and update it with WebAssembly | [Rust workspace](framework/rust) · [Live runtime](framework/rust/live) | [Rust counter](applications/rust-counter) · [Four live apps](applications/wasm-suite) |
| Choose controls and inspect their templates | [UI kit](framework/ui-kit) | [12 elements, 5 blocks and 2 page templates](https://pavlus.dev/ui-kit/) |
| Debug a message across components | [DevTools and agent](framework/debug-panel) | [Try a recording](https://pavlus.dev/docs/devtools/) |

See the [source directory guide](framework/README.md) for all framework packages and editor tooling. [Pavlus 3.0 migration notes](CHANGELOG.md) cover child store updates.

## Run a full request

Run these commands from the repository root after `npm ci`. Start Docker with Compose first. The example creates a local PostgreSQL database when `DATABASE_URL` is unset.

~~~sh
npm run dev -w flow-example
~~~

Open [Projects](http://127.0.0.1:5194/) and choose **Load projects**. Open the [live canvas](http://127.0.0.1:5194/flow.html) to trace a real request and inspect the source. Stop the server and run `npm run db:down -w flow-example` when finished.

## Explore the examples

- [Orbit](applications/orbit) serves a social network from Node.js with a small live browser client.
- [Nodum, Orbit, Forge and Pipeline](applications/wasm-suite) demonstrate server rendering, lazy modules and browser Wasm with Rust.
- [Stockroom](applications/stockroom) includes an inventory benchmark and reproducible load tests.
- [Diagram programming](applications/diagram-programming) and [visual programming](applications/visual-programming) explore visual editing.
- [Rubik](applications/rubik) demonstrates the Canvas 3D plugin.

## Develop the site and tools

The [documentation site](docs/site/README.md) uses stable Rust for the interactive Wasm lesson. With rustup installed, run

~~~sh
rustup target add wasm32-unknown-unknown
npx playwright install chromium
npm run docs:dev
~~~

Open [the site](http://localhost:5198/) or [the UI kit](http://localhost:5198/ui-kit). Run `npm run docs:test` for browser checks and `npm run debug:test` for extension checks. Run `npm run typecheck` to check all TypeScript workspaces. For `npm test` use a disposable PostgreSQL database via `DATABASE_URL`.

[MIT license](LICENSE)
