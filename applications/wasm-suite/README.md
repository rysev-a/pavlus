# Four live Pavlus apps in Rust

Start with [Nodum](http://127.0.0.1:5210/). The **Apps** menu switches applications. The avatar switches between six fictional demo profiles. Open a second browser profile or private window to try live collaboration.


| App | Try it |
| --- | --- |
| [Nodum](http://127.0.0.1:5210/) | Create a topic, quote a reply, vote, mark a solution, search by a phrase from a reply and download the discussion |
| [Orbit](http://127.0.0.1:5210/orbit) | Publish a photo post, comment, save it, send friend requests and chat directly |
| [Forge](http://127.0.0.1:5210/forge) | Edit a file on a new branch, inspect the Git diff, discuss and merge it, assign and close an issue |
| [Pipeline](http://127.0.0.1:5210/crm) | Create a deal and contact, drag the card to a new stage or use the stage selector, add a follow-up and complete it |

## Start locally

Use stable Rust with edition 2024 support, a C toolchain for bundled SQLite and Git with `merge-tree --write-tree` support. Run from this directory.

~~~sh
rustup target add wasm32-unknown-unknown
./run.sh
~~~

The server binds to loopback on port 5210. Set `PORT` to change it. The first run seeds fictional data in `data/store.sqlite` and initializes a separate bare Git repository at `data/harbor.git`. Use an empty directory for a fresh demo.

~~~sh
PORT=5211 PAVLUS_DATA="$(mktemp -d)" ./run.sh
~~~

The app reuses [Orbit's local photo collection](../orbit/media.txt) from `../orbit/public/media`. It runs independently of the Node version of Orbit. Run `./run.sh` again after editing templates, Rust, CSS or browser modules.

## A discussion that stays useful

Open [the input focus case](http://127.0.0.1:5210/topic/6-why-does-my-input-lose-focus-after-i-sort-rows). The question records the environment and previous attempts. Each reply has an author, timestamp and permanent link. **Reply** attaches a citation to an earlier message. The topic author can mark the answer that worked. **Save as text** downloads the public history with source links and solution attribution.

Search uses SQLite FTS5 with Unicode tokenization and prefix matching across the title, tag, body, environment, earlier attempts and replies. A matching reply links to its position in the discussion. Public pages include server-rendered HTML, canonical URLs and DiscussionForumPosting metadata. [The sitemap](http://127.0.0.1:5210/sitemap.xml) lists topic pages. Search and personal saved lists are excluded from indexing. This instance runs locally. No content is sent to a model or training service. Any future dataset needs a separate decision about permissions, attribution, privacy and removal.

## Architecture

- [Build](views/build.rs) uses the [Rust compiler](../../framework/rust/README.md) to turn [Pavlus templates](views/templates) into native views and seven Wasm modules. Nodum has separate feed, new-topic, thread and reply preview views. Orbit, Forge and Pipeline each have one.
- [HTTP and WebSocket host](server/src/main.rs) serves HTML and a matching view snapshot. The [screen table](server/src/browser.rs) selects the same view for HTTP and live navigation. Nodum uses hybrid delivery. The other three apps load their modules through the socket.
- Application code in [Nodum](server/src/nodum.rs), [Orbit](server/src/orbit.rs), [Forge](server/src/forge.rs) and [Pipeline](server/src/crm.rs) maps a page and message to effects. [The effect interpreter](server/src/model.rs) applies writes and navigation. Forge reads and writes a fixed set of files in its own demo Git repository.
- [Wire changes](../../framework/rust/live/src/wire.rs) include field replacements, removals and list edits. For example, posting one new reply appends it to the browser's copy of the thread. The [store plugin](../../framework/rust/live/browser/store.js) applies the change and dispatches `store.updated`. The [session](../../framework/rust/live/browser/session.js) returns a render effect for the [DOM plugin](../../framework/rust/live/browser/dom.js).

## Watch the screen load

Open the browser’s Network panel and reload the feed with caching enabled. Nodum receives JSON on `/live` and loads JavaScript and Wasm from `/pavlus-assets/`. Each URL includes a content hash. After a normal reload, unchanged files can come from the HTTP cache. The HTML and viewer-specific model stay fresh.

Use `PAVLUS_DELIVERY=websocket ./run.sh` to send code over the socket instead. On `/live`, find the `load` list, followed by one gzip binary frame per file and the JSON screen descriptor. The [live runtime](../../framework/rust/live/README.md) checks each file against the HTML manifest before use.

| First visit in one document | Files added |
| --- | --- |
| Feed | core.js, session.js, store.js, dom.js, events.js, router.js, feed.js, feed.wasm |
| Topic | thread.js, thread.wasm, composer.js, modules.js |
| Reply preview | preview.js, preview.wasm, panel.js |
| New topic | ask.js, ask.wasm |
| Back to a topic or reconnect | No additional files on the same build |

A direct visit to a topic gets the shared files plus the thread files. [Thread actions](browser/thread.js) return effects. The [composer](browser/composer.js) handles Enter, typing and focus. Moving to the feed removes its listeners. [Pipeline drag and drop](browser/board.js) loads only for the board. The native Nodum endpoint remains JSON-only.

### Try a lazy child in Nodum

Open [a thread](http://127.0.0.1:5210/topic/6-why-does-my-input-lose-focus-after-i-sort-rows), type a draft and click **Preview**. The thread keeps running while the [child handler](browser/preview.js), [view](views/templates/preview.pavlus) and [dialog plugin](browser/panel.js) load. The request carries the child name, visit number and ticket. In hybrid mode the reply names the files and the browser loads them over HTTP. The existing typing indication still works. Click **Back to editing** to unload the preview and keep the draft.

## Tests

From the repository root, install the workspace packages and Playwright's Chromium if needed. The test starts its own process on a spare port with a temporary database and repository.

~~~sh
npm install
npx playwright install chromium
cd applications/wasm-suite
./build.sh
cargo test --locked
node tests/browser.mjs
~~~

The [cache tests](tests/cache.mjs) measure real JS and Wasm transfers on cold visits and normal reloads in both live modes. They also delay a preview fetch across navigation and check that invalid code cannot run.

The [slow network test](tests/slow.mjs) delays real WebSocket frames, leaves during a thread load and returns to a thread before its old child finishes. It checks transient DOM insertions, browser history, drafts, cleanup and asset reuse. The browser test checks compressed transfer sizes, module digests and exports, plugin activation, readable HTML with scripting disabled, draft identity during live updates and server restart, Unicode search, cross-profile changes, real Git content after a merge, and phone-width layouts.

## Scope

These are local working examples of selected social network, code hosting, CRM and forum workflows. Demo profile selection provides no authentication or access control. Use fictional information. The server scans the current application's rows and recomputes models after writes. Git operations run synchronously, and Git changes and SQLite commits are separate durability boundaries. Large deployments would need authentication, moderation, pagination, bounded workers, transaction recovery and load testing.
