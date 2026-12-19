# Pavlus documentation site

[Open the site](https://alexeirysev.dev/pavlus/) · [Framework map](./docs.html#framework) · [Node.js](./docs.html#server) · [DevTools](./devtools.html)

[The Orbit guide](./orbit-guide.html) teaches the full Node.js app in 26
chapters. Follow [a post into PostgreSQL](./orbit-guide.html#publish),
[build a small feed](./orbit-guide.html#starter) and
[add a notes page](./orbit-guide.html#notes). Chapter links, search, progress
and examples work offline. The browser remembers completed chapters when
local storage is available.

Edit [the chapters](./scripts/orbit-book.ts) or [the feed exercise](./scripts/orbit-practice.ts),
then run `npm run docs:build`. The build reads the original source excerpts and
runs the Orbit router and handlers to generate the interactive examples.
For a full exercise check, use Node.js 24, Docker and Playwright Chromium.
Run `node docs/site/scripts/check-orbit-guide.ts` at the repository root.
It compiles two temporary apps, starts a disposable PostgreSQL container
and checks both exercises in separate browser contexts. This test leaves the
development database alone.

[Build Orbit with Pavlus](./orbit.html) walks through the Node.js social feed.
Play from the beginning to see the setup, or click Like and Save to compare
public and private updates. The build runs the real session handler and
template diff against sample data. The page needs no database connection.

[Create a user with Orbit](./workshop.html) is a hands-on companion to the feed
walkthrough. The published page lets readers inspect the source. To run it,
start Docker with Compose, use Node.js 24 and run the following from the repository root.

```sh
npm install
npm run docs:dev
```

Open [the local workshop](http://localhost:5198/docs/workshop.html).
Choose **Create all files** or save the seven [starter files](./examples/orbit-user)
one by one. Saving the final file stages the local Pavlus packages and the
compiled Live client under `output/orbit-workshop/`. Type `docker compose up`
in the workshop console to start Node and PostgreSQL. The preview listens on 127.0.0.1:5208.
Use example names and cities. These rows live in a dedicated workshop volume,
separate from Orbit profiles.

Submit a form and match the request ID above the editor to the INSERT and SELECT
in the console. Select a step to jump to the corresponding source. Open the
preview in a second tab to watch the broadcast while keeping an unsent draft.
Use **View rows** to query PostgreSQL directly. Edit a template, save it and
choose **Restart** to recompile. **Stop** keeps both the source and rows.

The browser console accepts `help`, `ls`, `docker compose up`, `psql` (the latest
20 rows) and `docker compose stop`. After file creation, you can also use a
regular terminal in `output/orbit-workshop/` and run `docker compose up`,
`docker compose logs -f web`
or `docker compose exec db psql -U orbit`. Reload the workshop after external edits.

The workshop itself runs on Pavlus. The [application](frontend/workshop-app.ts)
maps messages and state to effects. The [template](frontend/workshop.pavlus)
binds the file tree, editor, action diagram and console to that state. The
[browser entry](frontend/workshop.ts) mounts the pre-rendered template and
connects the browser to the preview. The [Live plugin](examples/orbit-user/frontend/client.js)
reports each request ID after the browser applies the [server’s reply](examples/orbit-user/backend/users.ts).

The integration test needs Docker and free ports 5198 and 5208. Run
`node docs/site/scripts/check-workshop.ts` from the repository root. It creates
its own temporary project and database and removes them after the test.

[Guides](./guides.html) starts with a working page counter. Build the [reading list](./guide.html),
[compose children](./composition/index.html), [practice routing](routing.html) and
[connect a Node.js API](./backend.html). For the concepts, see [Intro](./intro.html).
[Performance](./performance.html) compares six implementations of the same keyed list.
See the [benchmark instructions](../benchmarks/README.md) to reproduce the measurements.
The [compiler](compiler/README.md) and [composition](composition/README.md)
walkthroughs share one Pavlus workspace, navigation and playback controls.

[Rust, Wasm and WebSockets](./rust.html) follows a Nodum vote from initial HTML
through WebSocket delivery of the handler, Wasm view and composer, then a DOM update. Switch to **TypeScript · Plugin** to see
how Orbit requests the gallery by name and loads its JavaScript over HTTP.
Both examples run offline. The **Source** tab reads excerpts at build time
from the files listed in [rust.ts](scripts/rust.ts).

The [cache inspector](./rust.html#cache-demo) is a static Rust Pavlus app. It requires HTTP to measure downloads. Open [the local guide](http://localhost:5198/docs/rust.html#cache-demo), choose **Show files** and reload to compare transfers. The [exporter](static-rust/src/main.rs) writes fingerprinted modules under `pavlus-assets/`. Publish those files alongside the HTML. Development and preview servers mark them immutable. A deployed host controls its own cache headers.

Run these commands from the repository root with Node.js 24 and stable Rust.

```sh
npm ci
rustup target add wasm32-unknown-unknown
npm run debug:build     # rebuild the panel used by the online preview
npm run docs:dev        # http://localhost:5198/
npm run docs:build      # standalone HTML, starting at docs/site/index.html
npm run docs:test       # unit and browser tests with Playwright Chromium
npm run typecheck -w @pavlus/docs
```

Edit the Pavlus site templates in [frontend](frontend/), shared walkthrough
components in [shared](shared/) and lesson content in [scripts](scripts/).
The build renders shared navigation using Pavlus and bundles each page's
client with its CSS and data. The site serves [the landing page](index.html) at `/`,
the [UI kit](http://localhost:5198/ui-kit) at `/ui-kit` and
[the documentation pages](pages.mjs) under `/docs/`. The GitHub Pages build
adds the project prefix to these paths.

After verifying that the unlisted Chrome Web Store page is installable, set the
GitHub Actions repository variable `PAVLUS_CHROME_EXTENSION_ID` to the 32-letter
extension ID and run the **Pavlus site** workflow on `main`. The same environment
variable enables **Add to Chrome** in a local build. Leave it unset to offer
manual installation while the first release is under review.

The build **compiles every example in `examples.ts` with the real compiler**
(`framework/client/src/compiler`) and **runs the real runtime** (`framework/client/src/runtime`),
so the page shows exactly what the framework produces:

- the generated `render` / `diff` module for each template (verbatim),
- the middle data — the AST with each node's dependency set
  (`analyze.nodeDeps`), the thing that lets `diff` skip unchanged subtrees,
- the real vnodes `render(state)` returns and the real patches
  `diff(prev, next)` returns for every documented step.

## Adding a documentation page

Choose **Guides** for a runnable task with a clear result. Keep the sequence from the counter to the full Orbit app and link to the next task. **Docs** covers concepts, reference material and performance measurements. The **Under the hood** group collects the data flow and compiler diagrams.

- Register the page in [pages.mjs](pages.mjs) and its section in [navigation.ts](frontend/navigation.ts). Use the shared [header](frontend/navigation.pavlus) for guides and full-screen labs. Keep the main links visible in the first row and align the documentation links with the logo in the row below. A nested lab keeps its parent section selected.
- Use ordinary links between documents so each URL opens directly and works offline. For chapters in a document, use the [Pavlus section router](frontend/section-router.ts) to keep the hash, chapter picker and browser history in sync.
- Use `doc-tree` for the sidebar, `group` for headings and `item` for links. Mark the selected link with `aria-current`. Scope page styles to the page content so they leave the header dimensions unchanged.
- For template lessons, pass the compiled example to [compilerFigure](scripts/compiler-figure.ts). Keep the source, dependencies and outputs readable at phone width. Put long listings in the expandable inspector.

Run `npm run docs:test` to check the header across screen sizes, navigation history, offline examples and generated patches.

## Reading list

The [example](examples/reading-list/) uses the workspace packages. From the
repository root, use Node.js 24 and run

```sh
npm ci
cd docs/site/examples/reading-list
npx vitest run
npx vite
```

Open the address printed by Vite. Choose **One book**, **Shelf**, **HTTP** or **Routing**.
The HTTP example fetches [books.json](examples/reading-list/public/books.json)
from Vite. In the guide, the same HTTP plugin receives a simulated response
so you can exercise both failure and retry offline.

Edit [learn.ts](scripts/learn.ts) for the lesson text, [learn-client.ts](scripts/learn-client.ts)
for the lesson controls, [intro.ts](frontend/intro.ts) for the click inspector and [learn.css](scripts/learn.css) for the layout.
The docs build bundles the example into the pages and reads the code listings
directly from its files. Run `npm run docs:build` at the repository root
after changing the lessons or example.

## URL routing

[Practice URL routing](./routing.html) guides you through five changes to one URL.
Run `npm run docs:dev` from the repository root and visit
`/docs/guide/routing/books/garden` on the printed server. The guide keeps
`/docs/guide/routing` fixed. Edit the rest and watch each parent pass the
remaining path to its child. When opened from disk, the page keeps the practice
URL in the fragment so Back and Forward work within the same HTML file.

Choose **Routing** in the standalone reading list to try the same
[components](examples/reading-list/routing/routes.ts) under `/guide/routing`.
Edit [routing-client.ts](scripts/routing-client.ts) to change the exercises.

## Data flow canvas

Open [the runtime](./modules.html) and click **Play** to trace a
request from the browser to PostgreSQL and back. This page works offline
with sample rows. To capture a real request, run
`npm run dev -w flow-example` from the repository root and open
[the live diagram](http://127.0.0.1:5194/flow.html). See the
[example setup](../../applications/flow-example/README.md) for database details.

Playback follows 48 calls, from the DOM click listener to the final
`insertBefore()`. Drag the timeline above Browser UI to pause at any call.
Use the arrow keys to move one call at a time, or Home and End to jump to
either end of the timeline. **Play** resumes from the selected call.
The seven runtime labels jump to key points in the round trip.

Circles travel along the arrows in all three layers. Each circle fades as
it enters a block and reappears when data leaves. The V8, Node.js and
PostgreSQL icons glow while they process data. Blue marks the request and
green marks the reply. In each framework the core passes a message and state
to the application, then sends its effects to the plugins. **Motion** turns
the circles and icon animation on or off. The diagram follows the system's
reduced motion setting until you choose a preference in this browser.

Select a framework heading to zoom in and follow the active side. Select a
function to open its source. The frontend `diff()` button opens the compiled
view under `compiled-templates`.

The **Call data** panel follows each step and shows the input, context and
output. Select any of the 48 calls to pause and highlight its expression in
the editor. On phones, switch between the three tabs below the canvas.
The app captures the request, SQL result, response, store change and patches.
The animation reconstructs intermediate calls from the source.

Choose [**Imports**](./modules.html#imports) to focus on the files below the
frameworks. Each file card shows excerpts from the example. The code below
each directory shows the active call or the last handoff on that side.
Click a preview to open its highlighted line. Click an arrow inside a folder
to open its import statement or a symbol to see its definition. The blue **GET /projects**
arrow connects `Projects.load()` to the backend API. Click it to jump to
**Route table** and open the matching entry in `routes.ts`.

Drag to pan and use the wheel or pinch to zoom. **Fit** shows all three
layers. Click the zoom percentage to return to the opening position.
Drag the speed slider from 0.25× to 4× at any point during playback.
Space pauses or resumes playback. Fullscreen temporarily hides the file
tree and editor.

## Layout

| File                | What                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `runtime-demo.ts` / `runtime-view.html` | Generate the sample exchange and play the animated runtime. |
| `framework-view.html` | Link the frontend and backend framework blocks to the runtime and source editor. |
| `import-graph.ts` / `import-view.html` | Read local imports and symbol ranges and draw the two directory graphs. |
| `source-editor.html` | Browse the bundled sources and follow the active file and line. |
| `check-runtime.ts` | Test playback, source selection, fullscreen and mobile layout in Chromium. |
| `call-trace.ts` | Associate each step with its source statement, context and outgoing example data. |
| `module-map.ts` / `module-map.html` | Resolve call locations and assemble the standalone data flow canvas. |
| `build.ts`          | The entry point: compiles, runs, generates SVGs + `index.html`, checks SVG well-formedness.                   |
| `examples.ts`       | The eight part-I examples (template + states + steps), from a static element to a keyed list.                 |
| `run.ts`            | Compiles an example and runs `render`/`diff`; formats vnodes and patches for display.                         |
| `ast-view.ts`       | AST → labeled tree (SVG) and indented listing (HTML) with dependency sets.                                    |
| `svg.ts`            | Small SVG builder: panels, code blocks, arrows, tree layout, sequence steps.                                  |
| `diagrams.ts`       | The diagrams: per-example compile pipelines, the pure-concept architecture, the counter/users tick scenarios. |
| `demos.ts`          | The counter and users apps of part II — their real patches feed the scenario diagrams.                        |
| `page.ts`           | Reference content and layout. The [Pavlus controls](frontend/reference.ts) render actual patch output.                                                           |
| `check-geometry.ts` | Dev helper: bounds/overflow/overlap checks for the generated SVGs.                                            |

Diagrams are also written to `../diagrams/*.svg` so they can be embedded in
READMEs and issues directly.

The framework source excerpts on the page are sliced from the real files at
build time, so they cannot drift from the code.
