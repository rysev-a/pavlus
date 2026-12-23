# One Rust handler, two transports

Start with [the pure function](src/app.rs). You can run its tests with just Rust.

```sh
cd applications/rust-counter
rustc --edition 2024 --test src/app.rs -o /tmp/pavlus-counter-tests
/tmp/pavlus-counter-tests
```

```text
app(Add(5), 7)  →  [StoreSet(12), Reply(12)]
app(Get, 12)    →  [Reply(12)]
```

The [effect runner](src/main.rs) serializes each decision and state change.
It releases the store lock before the caller writes to a socket. Browsers
subscribe to the latest count, so a slow tab can skip intermediate values.
All connections share one in-memory counter. Restarting resets it.

## TCP only

Run `cargo run` from this directory. In a second terminal, run
`nc 127.0.0.1 5203` and enter one command per line.

```text
ADD 7
ADD -2
GET
RESET
```

[The TCP adapter](src/tcp.rs) sends one `OK <count>` or `ERR <reason>` line
per command. Integers are signed 32-bit values. Overflow leaves the store
unchanged. A line must include a newline within 64 bytes. Incomplete lines
are discarded on disconnect and idle clients time out after 60 seconds.

## TCP and a live browser

Stop the TCP-only instance first. The web build uses Node.js 24 and the
workspace dependencies from `npm install` at the repository root. From
this directory run

```sh
rustup target add wasm32-unknown-unknown
node build.mjs
cargo run --features web
```

Open [the counter](http://127.0.0.1:5202/). Click **+**, then send `GET`
and `ADD 5` from the TCP terminal. Click **Load preview** and move the
slider. It runs the same handler locally and shows its effects. Only the
server commits changes to the shared count. Both listeners bind to loopback.

1. [The build](build.mjs) uses the existing Pavlus compiler to generate HTML,
   event bindings and the text anchor for this fixed counter template. The
   server binary embeds the assets. Rebuild them after changing the template,
   client or shared handler.
2. [Rust](src/web.rs) serves HTML with the current count. The
   [Pavlus live client](../../framework/client/src/live/README.md) joins
   `/live` over WebSocket. A matching count needs no initial patch.
   The server sends a text patch when the shared value changes.
3. **Load preview** activates a named plugin. It receives a single binary
   WebSocket message on `/preview`, checks its build digest and instantiates
   [the Rust preview](web/preview.rs) with the compiled preview markup.
   Slider changes stay in the browser. The preview has no store or socket.

This experiment supports these fixed text slots. The general Pavlus template
compiler still runs in TypeScript at build time. The server runs independently
of Node. The optional module illustrates WebSocket delivery. For a reusable
module across visits, I would send its name and load a versioned HTTP asset.

## Checks

`cargo test` exercises the pure handler and real TCP connections, including
concurrent writes. After building and starting the web example,
`node tests/browser.mjs` uses Playwright Chromium to check SSR, text patches,
TCP updates, overflow and local Wasm execution. It resets the shared counter.
