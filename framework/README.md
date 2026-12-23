# Pavlus framework

A handler receives a message and the current state. It returns a list of effects. Plugins perform the work and send replies as new messages.

[Interactive introduction](https://pavlus.dev/docs/intro/) · [Framework map](https://pavlus.dev/docs/#framework) · [Migration notes](../CHANGELOG.md)

## Choose a starting point

| Directory | Package | Start here |
| --- | --- | --- |
| [core](core/src) | `@pavlus/core` | [Message queue](core/src/engine.ts) and [plugin contract](core/src/types.ts) shared by the TypeScript runtimes |
| [paths](paths) | `@pavlus/paths` | [Immutable path operations](paths/mod.ts) shared by the browser store and server requests |
| [client](client) | `@pavlus/client` | [Components](client/src/component/mod.ts), [template compiler](client/src/compiler), [runtime](client/src/runtime), [store changes](client/src/plugins/store/changes.ts), [browser plugins](client/src/plugins) and [Vite](client/src/vite) |
| [server](server) | `@pavlus/server` | Node.js [routing](server/src/routing.ts), request context and [HTTP, database and socket plugins](server/src/plugins) |
| [rust](rust/README.md) | Cargo workspace | [Compiler](rust/compiler), [native and Wasm runtime](rust/runtime), [module delivery](rust/live) and [fixture tests](rust/fixtures) |
| [ui-kit](ui-kit/README.md) | `@pavlus/ui-kit` | Browse [elements](ui-kit/src/elements), [blocks](ui-kit/src/blocks) and [templates](ui-kit/src/templates) |
| [debug-panel](debug-panel/README.md) | `@pavlus/devtools` | [Trace the engine](debug-panel/engine/trace.ts) and inspect [component lifetimes](debug-panel/engine/scope.ts). Connect the [development agent](debug-panel/agent) and inspect components in Chrome or Firefox |
| [editors](editors) | Editor tooling | Zed support and the tree-sitter grammar |
| [docs](docs) | Implementation notes | [Architecture](docs/architecture.md), [plugins](docs/plugins), [routing](docs/routing.md) and [tested examples](docs/core-and-frontend.md) |

Use the [reading list](../docs/site/examples/reading-list) for a browser-only app. Use [Projects](../applications/flow-example) for an API backed by PostgreSQL. Use the [Rust counter](../applications/rust-counter) to try a Rust handler and WebAssembly. Both server paths can serve browser applications independently.

## Try a change

Run `npm ci` at the repository root with Node.js 24. npm links the TypeScript packages by workspace name. The Rust workspace uses stable Rust with the `wasm32-unknown-unknown` target.

~~~sh
npm test -w @pavlus/core
npm test -w @pavlus/client
node framework/docs/examples/core-and-frontend.mjs
node framework/docs/examples/keyed-lists.mjs
cargo test --manifest-path framework/rust/Cargo.toml --workspace
~~~

See [the documentation site](../docs/site/README.md) for the public guide, compiler labs and full browser checks.
