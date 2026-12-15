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

## Runtime and module map

Open [the runtime](./modules.html) and click **Load projects** to trace a
request from the browser to PostgreSQL and back. This page works offline
with sample rows. To capture a real request, run
`npm run dev -w flow-example` from the repository root and open
[the live diagram](http://127.0.0.1:5194/flow.html). See the
[example setup](../../applications/flow-example/README.md) for database details.

Select a numbered square to jump to a step. The machines and both frameworks
share one canvas. Each framework contains an application, a core and plugins.
The core passes a message and state to the application, then sends its effects
to the plugins. The HTTP plugins exchange the request and response.

Select a framework heading to zoom in and follow the active side. Drag or
zoom manually to keep your own view. **Fit** brings both diagrams back into
view. Select a function to open its source line in the explorer. The frontend
`diff()` button opens the compiled view under `compiled-templates`.

Switch to [Module map](./modules.html#map) to see the selected call among all
48 calls. Choose **Data** to pause and inspect its input, context and output.
The app captures the request, SQL result, response, store change and patches.
The animation reconstructs the intermediate calls from the source.

Press Space to pause or resume and the arrow keys to step. Escape returns
to the module overview. Drag to pan and use the wheel or pinch to zoom.
Fullscreen temporarily hides the file tree and editor.

## Layout

| File                | What                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `runtime-demo.ts` / `runtime-view.html` | Generate the sample exchange and play the animated runtime. |
| `framework-view.html` | Link the frontend and backend framework blocks to the runtime and source editor. |
| `source-editor.html` | Browse the bundled sources and follow the active file and line. |
| `check-runtime.ts` | Test playback, source selection, fullscreen and mobile layout in Chromium. |
| `call-trace.ts` | Associate each step with its source statement, context and outgoing example data. |
| `module-map.ts` / `module-map.html` | Group calls by domain, extract their source and assemble the standalone page. |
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
