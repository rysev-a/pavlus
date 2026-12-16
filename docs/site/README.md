# pavlus documentation site

The landing page that explains the framework — generated, not written by hand.

```
npm run docs:build        # from the workspace root (node docs/site/scripts/build.ts)
open docs/site/index.html # or serve docs/ statically
node docs/site/scripts/check-runtime.ts # verify playback in Playwright Chromium
```

The build **compiles every example in `examples.ts` with the real compiler**
(`framework/src/compiler`) and **runs the real runtime** (`framework/src/runtime`),
so the page shows exactly what the framework produces:

- the generated `render` / `diff` module for each template (verbatim),
- the middle data — the AST with each node's dependency set
  (`analyze.nodeDeps`), the thing that lets `diff` skip unchanged subtrees,
- the real vnodes `render(state)` returns and the real patches
  `diff(prev, next)` returns for every documented step.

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
| `examples.ts`       | The seven part-I examples (template + states + steps), from a static element to a keyed list.                 |
| `run.ts`            | Compiles an example and runs `render`/`diff`; formats vnodes and patches for display.                         |
| `ast-view.ts`       | AST → labeled tree (SVG) and indented listing (HTML) with dependency sets.                                    |
| `svg.ts`            | Small SVG builder: panels, code blocks, arrows, tree layout, sequence steps.                                  |
| `diagrams.ts`       | The diagrams: per-example compile pipelines, the pure-concept architecture, the counter/users tick scenarios. |
| `demos.ts`          | The counter and users apps of part II — their real patches feed the scenario diagrams.                        |
| `page.ts`           | HTML + CSS + a few lines of vanilla JS (step tabs).                                                           |
| `check-geometry.ts` | Dev helper: bounds/overflow/overlap checks for the generated SVGs.                                            |

Diagrams are also written to `../diagrams/*.svg` so they can be embedded in
READMEs and issues directly.

The framework source excerpts on the page are sliced from the real files at
build time, so they cannot drift from the code.
