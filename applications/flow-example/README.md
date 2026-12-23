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

Open [the live diagram](http://127.0.0.1:5194/flow.html) and choose **Play**
to run the same component and API with a fresh request ID. Circles fade in
and out as data moves between blocks in the runtime, frameworks and files.
The active runtime icon glows while processing data. **Motion** controls
both animations independently of system settings.

Drag the timeline above Browser UI to pause at any of the 48 calls.
**Play** resumes the current request. At the end, **Play** starts a fresh
request. Click the browser illustration to start over at any time.
The toolbar slider adjusts playback from 0.25× to 4×. The seven runtime
labels jump to key points in the round trip. Click a framework heading to
zoom in and follow individual application, core and plugin calls.

**Call data** shows the input, context and output for each step. Use the
selector to pause at a call and highlight the matching code.
On phones, the panel appears below the canvas with a tab for each value.

Choose **Imports** to zoom to the frontend and backend files below the
frameworks. Each file shows short code excerpts. The previews below the
folders follow the trace and open the highlighted statement when clicked.
Select an arrow within a folder to see the import statement
or a symbol to open its source. Select the blue **GET /projects** arrow
between folders to follow `Projects.load()` to its route in `backend/routes.ts`.
Drag to pan and use the wheel or pinch to zoom. **Fit** shows the entire
canvas. Select the zoom percentage to reset the camera. Space pauses or
resumes, and the arrow keys change steps. Fullscreen hides the source panes
until you exit.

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
to refresh the bundled source and file graph.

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
local dev process and compares the app and the live trace with a direct read of PostgreSQL.
The build command bundles the frontend. The API and trace collector run
through the local dev command.
