# Projects flow example

Follow a click from a Pavlus component through the HTTP plugin, a Node.js
route and PostgreSQL, then back through the client store and DOM.

## Run locally

Use Node.js 24 and Docker Compose. From the repository root, run

```sh
npm install
npm run dev -w flow-example
```

Open [Projects](http://127.0.0.1:5194/) and click **Load projects**. The app
fetches [GET /projects](http://127.0.0.1:5194/projects) through Vite. The
Pavlus API listens on `127.0.0.1:3034`.

Open [the live diagram](http://127.0.0.1:5194/flow.html) and choose **Load projects**
to run the same component and API with a fresh request ID. Select a numbered
square to jump to a step. Drag or zoom anywhere on the diagram to explore
the application, core and plugins within each framework. Click a framework
heading to zoom in or **Fit** to return to the whole diagram. Click a
function to open its highlighted statement in the explorer. **Data** shows its
input, context and output. **Module map** expands the request into 48 calls.
Space pauses or resumes, and the arrow keys move one step at a time.
Fullscreen expands the canvas and framework, hiding the source panes until
you exit.

## Database

The dev command starts an isolated PostgreSQL 17 container on
`127.0.0.1:54348`. On startup the API runs [schema.sql](backend/schema.sql)
to create the projects table and insert two examples if their IDs are absent.
The Docker volume retains changes across restarts. Stop the dev process with
Ctrl+C and run `npm run db:down -w flow-example` to stop the container.

To use an existing PostgreSQL server, set `DATABASE_URL` in
`applications/flow-example/.env` to a **dedicated example database**.
This skips Docker and runs the same schema and seed statements there.

## How the replay works

[The component](frontend/Projects.ts) uses [the template](frontend/projects.pavlus)
and [the same mount function](frontend/mount.ts) on both pages. The viewer
captures the real request, store write and DOM patches. The local server
records the SQL effect, query result and HTTP response under the request ID.
Records stay in memory, are removed after collection and are limited to the
latest 32 requests.

The animation replays the captured values at the selected speed. Intermediate
calls are reconstructed from the framework source and recorded effects.
The timeline shows execution order and does not measure latency.
The [standalone diagram](../../docs/site/modules.html) uses sample rows and
works offline. Run `npm run docs:build` after changing the example or framework
to refresh the bundled source and excerpts.

## Checks

From the repository root, run

```sh
npm test -w flow-example
npm run typecheck -w flow-example
npm run build -w flow-example
node docs/site/scripts/check-runtime.ts
npm run test:e2e -w flow-example
```

The last two checks use Playwright Chromium. The end-to-end check requires the
local dev process and compares both views with a direct read of PostgreSQL.
The build command bundles the frontend. The API and trace collector run
through the local dev command.
