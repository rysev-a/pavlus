import { feedFiles, composer } from "./orbit-practice.ts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  feature,
  initial,
  route,
  Session,
  Invalid,
} from "../../../applications/orbit/server/domain.ts";

const app = "applications/orbit/";
const root = resolve(import.meta.dirname, "../../..");
const client = "framework/client/src/live/mod.ts";

function block(file: string, code: string, href = "", added?: number[]) {
  return { file, code, href, added };
}

// Keep the setup and closing braces in place as each lesson inserts code.
// Locate the edits in source order so repeated lines like "});" stay distinct.
function serverSnapshots() {
  const file = "server/server.ts";
  const lines = readFileSync(resolve(root, app + file), "utf8")
    .trimEnd()
    .split("\n");
  const sections: [number, string][] = [
    [1, "  const database ="],
    [2, "    verify(req) {"],
    [1, "  });"],
    [3, "  function app(m: Message)"],
    [4, '    if (["ws.open",'],
    [3, "    return [];"],
    [4, "  const query ="],
    [0, "}"],
  ];
  const introduced = lines.map(() => 0);
  let from = 0;
  for (const [step, marker] of sections) {
    const start = lines.findIndex(
      (line, i) => i >= from && line.startsWith(marker),
    );
    if (start < 0) throw Error(`Check Orbit ${file} for ${marker}`);
    introduced.fill(step, start);
    from = start + 1;
  }
  return [1, 2, 3, 4].map((step) => {
    const code: string[] = [];
    const added: number[] = [];
    lines.forEach((line, i) => {
      if (introduced[i] > step) return;
      code.push(line);
      if (introduced[i] === step) added.push(code.length);
    });
    const first = introduced.indexOf(step) + 1;
    const last = introduced.lastIndexOf(step) + 1;
    return block(
      file,
      code.join("\n"),
      `https://github.com/rysev-a/pavlus/blob/main/${app}${file}#L${first}-L${last}`,
      added,
    );
  });
}

// Show the original source and link to the same range. A moved anchor breaks
// the docs build instead of silently teaching an unrelated piece of code.
function src(
  file: string,
  start: string,
  count: number,
  anchor: string,
  before = 0,
) {
  const path = file === client ? file : app + file;
  const source = readFileSync(resolve(root, path), "utf8").split("\n");
  const first =
    source.findIndex((line) => line.trimStart().startsWith(start)) + 1 - before;
  const last = first + count - 1;
  const lines = source.slice(first - 1, last);
  if (first < 1 || !lines.join("\n").includes(anchor) || lines.length !== count)
    throw Error(`Check Orbit lesson ${file}:${first}–${last} for ${anchor}`);
  const indent = Math.min(
    ...lines.filter(Boolean).map((line) => line.search(/\S/)),
  );
  return block(
    `${file} · ${first}–${last}`,
    lines
      .map((line) => line.slice(indent))
      .join("\n")
      .trimEnd(),
    `https://github.com/rysev-a/pavlus/blob/main/${path}#L${first}-L${last}`,
  );
}
const shell = (cmd: string) => block("Terminal · repository root", cmd);
const db = (query: string) =>
  shell(
    `docker compose -f applications/orbit/compose.yaml exec -T db psql -U orbit -d orbit -c "${query}"`,
  );
const step = (
  title: string,
  body: string,
  sample?: ReturnType<typeof block>,
  tryIt = "",
) => ({ title, body, sample, tryIt });
type Example = { label: string; input: string; output: string };
function chapter(
  part: string,
  id: string,
  title: string,
  lead: string,
  steps: ReturnType<typeof step>[],
  check: string,
  examples: Example[] = [],
) {
  return { part, id, title, lead, steps, check, examples };
}

function routes() {
  return [
    "/",
    "/?tab=friends",
    "/u/2",
    "/groups",
    "/groups/3",
    "/messages/2",
    "/search?q=lake%20day",
    "/post",
    "/u/0",
    "//example.org",
  ].map((label) => {
    try {
      const page = route(label);
      return {
        label,
        input: "route(" + JSON.stringify(label) + ")",
        output: JSON.stringify({ page, feature: feature(page) }, null, 2),
      };
    } catch (err) {
      if (!(err instanceof Invalid)) throw err;
      return {
        label,
        input: "route(" + JSON.stringify(label) + ")",
        output: "Invalid · " + err.message,
      };
    }
  });
}

async function actions() {
  const cases: [string, string, number?, string?][] = [
    ["picker", "/"],
    ["more", "/"],
    ["publish", "/", undefined, "Hello Orbit"],
    ["publish", "/groups/3", undefined, "Meet at the lake"],
    ["like", "/", 1213],
    ["save", "/", 1213],
    ["reply", "/post/1213", 1213, "Beautiful!"],
    ["send", "/messages/1", undefined, "Hi Alex"],
    ["favorite", "/music", 1],
  ];
  return Promise.all(
    cases.map(async ([event, url, key, body]) => {
      const state = { viewer: 2, page: route(url), local: initial() };
      const input = {
        key,
        values: body ? { body } : ({} as Record<string, string>),
      };
      const [effect] = await new Session().event(state, event, input);
      if (effect?.plugin !== "scene")
        throw Error("Missing Orbit example " + event);
      return {
        label: event + (url.startsWith("/groups") ? " in group" : ""),
        input: JSON.stringify(
          { viewer: state.viewer, url, event, ...input },
          null,
          2,
        ),
        output: JSON.stringify(effect, null, 2),
      };
    }),
  );
}

const feed = "Build a working feed";
const labFile = (name: keyof typeof feedFiles) =>
  block("output/orbit-lab/" + name, feedFiles[name]);
const setup = "Getting started",
  web = "Routes & pages",
  data = "PostgreSQL & writes",
  live = "Live updates",
  features = "Social features",
  practice = "Build your own feature";

export async function orbitBook() {
  const [listener, upgrade, requests, plugins] = serverSnapshots();
  return [
    chapter(
      setup,
      "start",
      "Build Orbit with Pavlus",
      "Build a social feed that works on the first HTTP request, saves posts in PostgreSQL and updates a second browser over WebSocket. Start with applications/orbit, rebuild its feed in a separate folder, then add a private notes page.",
      [
        step(
          "Choose a small first milestone",
          "Publish one post as Alex, then read it as Mira. That single feature needs a URL, a template, an event handler, a database write and a way to refresh open pages. You’ll assemble those pieces in order, then add a private notes page yourself.",
          block(
            "The round trip",
            `Browser  →  GET /  →  page model  →  HTML
Form     →  publish  →  posts handler  →  SQL
Database →  fresh models  →  view.diff  →  browser patches`,
          ),
        ),
        step(
          "Prepare the workspace",
          "Use Node.js 24 and Docker with Compose. Start Docker first. If you already have this repository, skip the first two commands and run the rest at its root. npm links the Pavlus workspaces used by Orbit.",
          shell(`git clone https://github.com/rysev-a/pavlus.git
cd pavlus
node --version
docker compose version
npm ci`),
        ),
        step(
          "Locate the three working directories",
          "Open the project in your editor. Paths such as server/domain.ts in this guide are relative to applications/orbit. Terminal commands run from the repository root. Read the source cards as excerpts. You’ll write full files in the feed lab and add a new feature in the final exercise.",
          shell("ls applications/orbit/{server,views,tests}"),
          "Find server/main.ts, views/feed.pavlus and tests/browser.ts. These are the entry point, the visible feature and its browser test.",
        ),
        step(
          "Launch the finished app first",
          "Leave this process running in terminal A. It builds the browser bundle, starts PostgreSQL, applies the schema and opens a local HTTP server. Use terminal B for all later commands. Restart terminal A after source or template edits.",
          shell("npm run dev -w orbit"),
          "Open http://127.0.0.1:5201/ and look for the composer. If startup fails, check ports 5201 and 54351 and run docker info.",
        ),
        step(
          "Give the two viewers separate cookies",
          "Visit /demo/1 in the first browser. Open http://127.0.0.1:5201/demo/2 in a private window. Both redirect to the feed. Keep Alex and Mira open throughout the course. Use sample data because anyone with local access can switch demo identities.",
          shell(
            "curl -sS http://127.0.0.1:5201/ | grep -o 'data-live=\"connecting\"'",
          ),
          "Type a draft as Alex. Like the lake photo as Mira. Alex’s count should change while his draft stays in place. If the photo has moved, use any post both viewers can see.",
        ),
      ],
      "You can load Orbit in two separate browser profiles, identify the account in each and get HTML from curl. Leave the database running.",
    ),
    chapter(
      setup,
      "boot",
      "Start the server and database",
      "Start with a working process boundary. Node owns the app, Compose owns PostgreSQL and Vite builds the code that runs in the browser.",
      [
        step(
          "Build the browser entry",
          "The dev script runs the build before Node starts. Vite bundles server/runtime.ts into dist/live.js. Extra browser capabilities become separate files that the Live runtime can import later.",
          src("server/build.ts", "await build(", 13, "modulePreload"),
          "In terminal B, list applications/orbit/dist. Inspect the size printed in terminal A before assuming the whole framework ships with every page.",
        ),
        step(
          "Connect Compose to Node",
          "The container listens on 5432. The host connects through 127.0.0.1:54351. The named volume survives a normal shutdown. The health check gives the Node process a way to wait until PostgreSQL accepts connections.",
          src("compose.yaml", "image: postgres:17-alpine", 15, "pg_isready", 1),
        ),
        step(
          "Run the startup sequence",
          "Read main.ts from top to bottom. Compose runs in the app directory. Only after it reports healthy does start receive the local connection URL and HTTP port. The credentials here are for this local demo.",
          src("server/main.ts", "execFileSync(", 11, "--wait"),
        ),
        step(
          "Verify the actual database",
          "Run a read through the Compose service. This uses psql inside the container, so a separate PostgreSQL installation on your machine is unnecessary.",
          db(
            "select current_database(), current_user, count(*) as profiles from people;",
          ),
          "Expect orbit, orbit and 12 on a fresh fixture. If the table is missing, check the schema errors in terminal A.",
        ),
        step(
          "Practise a safe restart",
          "Stop terminal A with Ctrl+C. Bring down the Compose service, then start Orbit again. Ordinary shutdown keeps your data. Removing the volume would delete your local changes.",
          shell("npm run db:down -w orbit\nnpm run dev -w orbit"),
        ),
      ],
      "The feed comes back after restart. You know which terminal owns the process and which port belongs to PostgreSQL.",
    ),
    chapter(
      setup,
      "server",
      "Wire HTTP and WebSocket",
      "Each step builds on the same server.ts file. The imports and asset setup are already in place. Add the lines marked + and keep the dimmed lines unchanged.",
      [
        step(
          "Create one listener",
          "Inside start(), connect to the database and create an HTTP listener on loopback. Pass the same socket to the WebSocket plugin so the browser can open /live on the same origin.",
          listener,
        ),
        step(
          "Define the upgrade boundary",
          "Add verify(req) after maxConnections in the WebSocket options. Check that Origin matches the local Host before accepting the upgrade. The 16 KiB payload limit applies to WebSocket messages. Photos travel over HTTP.",
          upgrade,
        ),
        step(
          "Separate page requests from assets",
          "Add app(m) just below the WebSocket setup. GET and HEAD take the ordinary path. POST /upload and uploaded images go to the live visitor. Unknown asset paths return 404. Page requests produce a visit effect, and live.response carries the final HTTP effect back.",
          requests,
        ),
        step(
          "Connect the plugins",
          "Before app(m) returns an empty list, forward socket events to the live plugin. Then, below app(m), give the live plugin the database query function and register all three plugins with createServerApp.",
          plugins,
        ),
        step(
          "Check both branches",
          "Request one static asset, one missing page and a method the demo does not accept. Compare those with the /live connection in the Network panel of a browser tab.",
          shell(`curl -sI http://127.0.0.1:5201/live.js
curl -si http://127.0.0.1:5201/unknown | head -1
curl -si -X POST http://127.0.0.1:5201/ | head -1`),
          "Expect 200, 404 and 405 respectively. A successful socket upgrade appears separately in the browser.",
        ),
      ],
      "You can follow an HTTP request to a visit effect and a socket message to a receive effect. Neither route needs a separate REST endpoint for every button.",
    ),
    chapter(
      web,
      "routing",
      "Turn URLs into pages",
      "Use one route function for the first visit, in-app navigation and history. Explore real route results below before wiring any view.",
      [
        step(
          "Define the output contract",
          "A Page keeps the path and query for history, a section called area, a numeric id, the selected tab and search text q. An empty area represents the home feed. A zero id means there is no selected record.",
          src("server/domain.ts", "export interface Page", 7, "area"),
        ),
        step(
          "Accept local paths",
          "Check the value before calling new URL. A leading double slash could change the URL’s host. Reject control characters and oversized input. Split the pathname from the query before parsing IDs.",
          src("server/domain.ts", "export function route(", 12, "new URL"),
        ),
        step(
          "Separate a missing page from bad input",
          "The router accepts IDs on profiles, posts, groups and messages. A profile or post needs an ID. A number outside the positive PostgreSQL int range raises Invalid. Unsupported shapes produce the missing area, which the model turns into an empty page.",
          src("server/domain.ts", "const valid ", 19, "named"),
          "Compare /post, /post/1213, /u/0 and /u/999999. A syntactically valid ID can still refer to a missing row.",
        ),
        step(
          "Keep search shareable",
          "Read q with URLSearchParams. Trim the decoded text and keep at most 80 characters. The search handler encodes the user’s input before navigation. Other parameters, including the pagination cursor, stay in page.url.",
          src("server/domain.ts", "url: url.pathname", 8, "searchParams", 1),
        ),
        step(
          "Pick the handler family",
          "A route chooses the default child. The group directory uses social actions. A specific group shows a feed and defaults to posts. The feature name alone does not determine whether a page exists.",
          src("server/domain.ts", "export function feature(", 16, "groups"),
          "In the examples, switch between /groups and /groups/3. Notice that the area stays the same while the child changes.",
        ),
        step(
          "Try a route from the terminal",
          "Import Orbit’s actual TypeScript entry with Node 24. Change the path and run the command again. This test needs neither a server process nor a database connection.",
          shell(`node --input-type=module <<'JS'
import { route, feature } from './applications/orbit/server/domain.ts'
const page = route('/messages/2?tab=unread')
console.log(page, feature(page))
JS`),
        ),
      ],
      "Predict the area, ID and child for /messages/2 and /groups/3. Then open each address directly, reload and confirm it returns the same screen.",
      routes(),
    ),
    chapter(
      web,
      "navigation",
      "Make links and Back work",
      "Keep links usable on a fresh document. Once the socket is ready, let the Live client ask the server for the next screen.",
      [
        step(
          "Build navigation from data",
          "Add one row per destination to the nav array. The first field becomes a path, the second names an icon and the optional fourth adds a count. The current area determines the active item.",
          src("server/models.ts", "const nav ", 16, "bookmark"),
        ),
        step(
          "Let the browser keep ordinary link behavior",
          "Inspect the delegated click listener in the framework. An unmodified same-origin link with no target, hash or download becomes a navigate packet when Live is ready. A new-tab click still loads a document.",
          src(client, "el instanceof HTMLAnchorElement", 12, "navigate", 2),
        ),
        step(
          "Reset page-local state",
          "In processPacket, parse the new URL and replace local with initial(). Spreading the existing state preserves viewer and track. The server asks for a scroll reset and only supplies a history URL for a forward navigation.",
          src("server/live.ts", "if (!c.prev) ", 9, "p.pop"),
        ),
        step(
          "Respect history traversal",
          "When Back or Forward changes the address, send the path with pop enabled. The client already moved in history, so a second push would create a loop. A disconnected browser can reload the page.",
          src(client, '"popstate",', 8, "popstate", 1),
          "Open /friends, then /messages/2, then press Back twice. Inspect the navigate packets in the Network panel. Compare a normal click with a pop.",
        ),
        step(
          "Check a direct entry point",
          "Load a saved address with curl. The title and content come from the server on the initial request. Use the same URL with JavaScript disabled to verify ordinary links still work.",
          shell(
            `curl -sS 'http://127.0.0.1:5201/search?q=lake' | grep -o '<title>[^<]*'`,
          ),
        ),
      ],
      "Clicking a link updates the address, Back restores the previous screen and opening the same link in another tab returns a complete document.",
    ),
    chapter(
      web,
      "state",
      "Choose where state lives",
      "Decide what each value must survive. Follow a draft, an open photo picker, a playing track and a saved post through the same navigation.",
      [
        step(
          "Start with the connection",
          "Create a separate State per socket. viewer identifies the sample account. page represents the URL. local describes transient screen controls and track can survive navigation.",
          src("server/domain.ts", "export const initial ", 16, "viewer"),
        ),
        step(
          "Keep unsent text in the browser",
          "Type a post but leave it unsent. The composer uses a named textarea and the client collects its value on submit. A same-page patch to a different post can leave that exact textarea intact. Replacing the whole page can lose the draft.",
          src("views/feed.pavlus", "if compose", 10, 'name="body"'),
        ),
        step(
          "Return a local change",
          "Opening the picker or asking for more rows only needs a local delta. The live plugin merges it and renders again. This can cause database reads to construct a model, even though no write query was returned.",
          src("server/modules/posts.ts", "const club ", 6, "picker"),
          "Open the picker as Alex. It stays closed for Mira. Navigate to Friends and back to the feed. The picker starts closed again.",
        ),
        step(
          "Choose durable storage deliberately",
          "Orbit does not call store.set to persist a post. The server’s scene result describes a state transition and can include a parameterized query. A normal Pavlus in-memory store update by itself cannot commit a PostgreSQL row.",
          src("server/domain.ts", "export type Result ", 11, "scene"),
        ),
        step(
          "Prove the lifetime of a value",
          "Save a visible post as Mira, reload /saved and open it again in another Mira session. Contrast that with a fresh visit after opening the photo picker. A database row belongs to the viewer across connections.",
          db(
            "select post, kind from reactions where who=2 and kind='save' order by created desc limit 5;",
          ),
        ),
      ],
      "You can choose among a form field, page-local state, connection state and PostgreSQL for a new feature. A saved item should still exist after the server restarts.",
    ),

    chapter(
      data,
      "schema",
      "Design the social tables",
      "Work backward from the feed. A post needs an author, optional community, text, photo and stable key. A reaction also needs to remember who acted.",
      [
        step(
          "Model accounts and friendships",
          "Keep a row per person. A friend request has a direction, which matters when one person accepts it. The unique index sorts both IDs so the reverse request cannot create a duplicate pair.",
          src(
            "server/schema.sql",
            "create table if not exists people ",
            9,
            "one_pair",
          ),
        ),
        step(
          "Separate membership from authorship",
          "The club owner and the members have different roles. A composite primary key stops a viewer joining the same club twice. Later the publish statement checks membership in the same statement as the insert.",
          src(
            "server/schema.sql",
            "create table if not exists clubs ",
            6,
            "members",
          ),
        ),
        step(
          "Choose a stable post key",
          "Post IDs come from PostgreSQL. Pass that ID through the model, keyed template loop and event payload. An index on (author, id desc) supports newest-first profile reads. The other index does the same for a club.",
          src(
            "server/schema.sql",
            "create table if not exists posts ",
            6,
            "posts_by_author",
          ),
        ),
        step(
          "Represent likes and saves separately",
          "One person can like and save the same post. The primary key includes kind, so each action exists at most once per viewer and post. Deleting a post removes reactions and replies. A shared copy keeps its text and loses its original reference.",
          src(
            "server/schema.sql",
            "create table if not exists reactions ",
            10,
            "reactions",
          ),
        ),
        step(
          "Inspect the fixture before writing",
          "The schema installs a sample world once. The seed block exits if people already exist. On a fresh database you should see 12 people, eight communities and 1,213 posts. Existing work changes those counts.",
          db(
            "select (select count(*) from people) as people, (select count(*) from clubs) as clubs, (select count(*) from posts) as posts;",
          ),
          "When adding a table, place its DDL before the seed block. Changing an existing CREATE TABLE IF NOT EXISTS definition does not migrate an installed table.",
        ),
      ],
      "Explain why a second like cannot create another like row and why a save can coexist with it. Find the constraints that enforce both rules.",
    ),
    chapter(
      data,
      "database",
      "Connect the PostgreSQL plugin",
      "Give the live layer one query function. Use the same boundary for an initial page read, a user action and a refresh that has no HTTP request attached.",
      [
        step(
          "Create a pool once at boot",
          "The Postgres plugin gets a connection URL, an eight-second default timeout and a maximum of twelve pooled connections. The server creates this pool once. Opening one for every browser would waste database connections.",
          src("server/database.ts", "export type Query", 7, "max: 12"),
        ),
        step(
          "Apply the schema before listening",
          "The startup query reads the trusted schema file. If it fails, close the pool and abort startup. This keeps the server from accepting requests against a partially configured database.",
          src("server/database.ts", "try {", 8, "schema.sql"),
        ),
        step(
          "Adapt reply messages to one read",
          "Follow pg.query into db.handle. The plugin dispatches rows or error. This small adapter captures the response in the Promise for that operation. Each concurrent read has its own reply destination.",
          src("server/database.ts", "const query: ", 14, "replyTo"),
        ),
        step(
          "Bind a value instead of concatenating SQL",
          "Run the same sql tag Orbit uses. Inspect the result before executing anything. The apostrophe stays in the parameter array. PostgreSQL receives the statement and values separately when the plugin runs.",
          shell(`node --input-type=module <<'JS'
import { sql } from '@pavlus/server'
const search = "Mira's"
console.log(sql\`select id from posts where body=\${search}\`)
JS`),
        ),
        step(
          "Check a real read",
          "Choose the lake post, join its author and return the body. Compare the output with /post/1213. Substitute a current ID if someone deleted the seed post.",
          db(
            "select p.id, a.name, p.body from posts p join people a on a.id=p.author where p.id=1213;",
          ),
        ),
      ],
      "The SQL example prints a parameter placeholder and the separate text value. You can point to the code that actually sends a query to PostgreSQL.",
    ),
    chapter(
      data,
      "model",
      "Build a page model",
      "Turn a database snapshot into the exact data the template needs. Keep row types, viewer-specific flags and the shared navigation together on the server.",
      [
        step(
          "Start with the viewer",
          "model receives a query function, the connection’s state and a set of online viewers. The read helper unwraps rows. Its generic parameter describes the expected result in TypeScript. Keep the SELECT aliases in sync with that shape.",
          src(
            "server/models.ts",
            "export async function model(",
            9,
            "read<Person>",
          ),
        ),
        step(
          "Read the shared shell",
          "Start independent reads for people, clubs, outings and activity with Promise.all. Compute unread counts relative to me. A contact can appear online even before any letter has been read.",
          src("server/models.ts", "const users ", 12, "online"),
        ),
        step(
          "Compose the feed filters",
          "Build each condition as a parameterized SQL fragment. A profile adds an author, a group adds a club, /saved checks a viewer-specific row and search checks text. Combine only the active fragments.",
          src("server/models.ts", "const filters ", 13, "p.author"),
        ),
        step(
          "Separate counts from personal flags",
          "Count all likes on the post but qualify liked and saved by the viewer. Ask for one extra result beyond the visible limit. Its presence tells the template whether to offer more rows.",
          src("server/models.ts", "const records ", 7, "sql.join"),
          "Compare the same post as Alex and Mira. Both see the same count. Only the viewer who pressed Like sees their heart selected.",
        ),
        step(
          "Translate rows into view data",
          "Trim the extra row and attach author details, a permalink, ownership and editor flags. The template can now decide what to show without SQL or knowledge of the connection.",
          src("server/models.ts", "const posts ", 12, "own:"),
        ),
        step(
          "Return a named view and identity",
          "Use show to return the view name, title, shared shell, page state and plugin names. Feed identities include the URL so changing a filter can replace the content while the surrounding shell stays mounted.",
          src("server/models.ts", "function show(", 16, "identity"),
        ),
      ],
      "Visit /, /u/2, /saved and /search?q=lake. Find one filter and one field in the model that explain each visible difference.",
    ),
    chapter(
      data,
      "templates",
      "Compile the feed into HTML",
      "Write the initial document before wiring events. A reader should be able to follow a post link even if the WebSocket has not connected.",
      [
        step(
          "Compile a trusted template",
          "The server selects a filename from the model. On first use it reads the .pavlus file, compiles it into a view and caches it by name. Restart the server to pick up template edits.",
          src("server/render.ts", "const compiled ", 14, "compileToView"),
        ),
        step(
          "Give each row an identity",
          "Write a keyed loop over posts. Each key is the database ID. If someone inserts a new item at the top, existing rows still have the same keys even though their positions change.",
          src("views/feed.pavlus", "for p in posts ", 12, "key p.id"),
        ),
        step(
          "Bind a button to the correct record",
          "Pass p.id as the event key. p.liked controls styling while p.likes supplies the count. The browser has everything needed to identify the clicked post without an array index.",
          src("views/feed.pavlus", "div.reactions", 11, "like(p.id)"),
        ),
        step(
          "Split the document into five regions",
          "Keep top, side, page, rail and player independent. Each region has a slot, identity, compiled view and state. Most screens replace only page on navigation. The search term can also change the top region’s key.",
          src("server/render.ts", "type Region ", 15, "player"),
        ),
        step(
          "Return useful HTML",
          "The HTTP visitor selects the viewer, parses the path, reads a model and chooses the status. documentOf renders the regions with Live markers, a version fingerprint and a reference to the small browser entry.",
          src("server/live.ts", "const viewer = account(req.", 9, "documentOf"),
        ),
        step(
          "Inspect the response before JavaScript",
          "Read the raw body and find the initial HTML, live.js and event bindings. The compiled template functions remain on Node. Try the same link with JavaScript disabled and follow an author link.",
          shell(
            `curl -sS http://127.0.0.1:5201/post/1213 | grep -oE 'data-version="[^"]+"|/live.js|data-pv-click="[^"]+"' | head`,
          ),
        ),
      ],
      "View Source includes the post content, version and binding metadata. Interactive controls become active when Live is ready.",
    ),
    chapter(
      live,
      "join",
      "Join the live document",
      "Connect one browser to one server session. Use the rendered HTML as the starting point for the first update.",
      [
        step(
          "Boot the generic browser runtime",
          "Look at the entire browser entry. startLive handles the socket, browser events and DOM patching. The social handlers, page model and SQL stay in the Node process.",
          src("server/runtime.ts", "import { startLive ", 3, "startLive"),
        ),
        step(
          "Create the server-side connection",
          "The server keeps a Session root, state, previous render and queue per connection. The viewer comes from the demo cookie. Each open tab has its own connection, even when two tabs share that cookie.",
          src("server/live.ts", "type Connection ", 10, "Session"),
        ),
        step(
          "Send the initial URL and version",
          "Open DevTools, select Network, filter for WebSockets and reload. Select /live and inspect its messages. Find join with the browser path and the fingerprint from the document.",
          src(client, 'case "open":', 7, "join"),
        ),
        step(
          "Compare the initial document",
          "On the first render, hash the HTML for the current model. If the version still matches, the server can send an empty blocks array. A changed feed or presence indicator between HTTP and join may require replacement HTML.",
          src(
            "server/render.ts",
            "export function changes(",
            10,
            "fingerprint",
          ),
        ),
        step(
          "Wait for readiness",
          "After joining, the server remembers the new regions. A ready frame unlocks browser events, updates the root marker and carries a resume token. Later renders compare against those remembered regions.",
          src("server/live.ts", "await c.root.activate(", 16, "resume"),
          "In the browser console, evaluate document.documentElement.dataset.live. Wait for online before submitting a post.",
        ),
      ],
      "Locate the initial join and the ready reply. Explain how an empty blocks array can still mean the page is fully interactive.",
    ),
    chapter(
      live,
      "handlers",
      "Dispatch to a lazy child",
      "Connect a browser event to a pure feature handler. Use the examples to inspect actual effects computed by Orbit before any SQL runs.",
      [
        step(
          "Decode the packet",
          "The Live client delegates clicks to the nearest bound element. A like sends an event name and the post ID. The server already knows the viewer and current URL. These are contextual inputs to the handler.",
          src(client, "const el = ev.target.closest", 6, "pvClick"),
        ),
        step(
          "Reject stale bindings",
          "Reconstruct the last server view and look for the exact event name and payload. Also validate form values as strings. If a button disappeared, the server can reject the action before dispatch. Ownership checks still belong in the database statement.",
          src("server/render.ts", "// Match a browser event", 15, "contains"),
        ),
        step(
          "Attach the child on demand",
          "Session.activate looks for a previously registered child. On a miss it imports the corresponding module and attaches it. The server can warm a page’s default feature during render. Later events reuse that child.",
          src("server/domain.ts", "export class Session ", 5, "attachChild"),
        ),
        step(
          "Route a local message",
          "Search is handled at the root. Playback and friendship events can originate on several screens, so they explicitly select a child. Other events use feature(page). The root dispatches posts.like and the posts child receives like.",
          src("server/domain.ts", "async event(", 25, "target"),
          "To follow the same call in DevTools, start Orbit with npm run debug -w orbit and open the private DevTools link from your terminal. Like a post, choose posts.like in Jump to action, then select What next? to follow the query and each browser update.",
        ),
        step(
          "Read the returned effect",
          "Orbit uses a local convention named scene.change. Session.event returns an array. The live plugin takes the first effect and interprets its result and optional query directly. Adding another effect to this array would not schedule it automatically.",
          src("server/live.ts", "const [effect] ", 12, "effect.plugin"),
          "Compare picker, publish, like and save in the examples. Find the query, parameter values, reset flag and privateTo list. The picker has no SQL query.",
        ),
      ],
      "Given a button with @click=like(p.id), you can trace the post ID into the handler and the viewer ID into its SQL parameters.",
      await actions(),
    ),
    chapter(
      live,
      "publish",
      "Save a post to PostgreSQL",
      "Make the first complete write. Publish a message as Alex and prove it reached PostgreSQL independently of what the feed displays.",
      [
        step(
          "Collect a named field",
          "Type Orbit lab 01 in the home composer. The form maps submit to publish and the textarea’s name becomes the body property. A button with type=button can open the picker without submitting the form.",
          src(
            "views/feed.pavlus",
            "form(@submit.prevent=publish)",
            8,
            "publish",
          ),
        ),
        step(
          "Follow the submission",
          "Click Post and look at the outgoing WebSocket packet. The client assigns a sequence number and remembers the submitted values. It blocks another submit on the same form while that request is busy.",
          src(client, '"submit",', 18, "++serial", 1),
          "Find event = publish and values.body = Orbit lab 01. Record the sequence number. There is no separate POST /posts request.",
        ),
        step(
          "Validate in the child",
          "Trim body, allow a photo-only post and reject an empty submission. line checks text size and rejects a null character. The actor comes from the session, while the selected photo and group come from local state and the page.",
          src("server/modules/posts.ts", 'case "publish": ', 11, "line(body)"),
        ),
        step(
          "Enforce membership during the insert",
          "INSERT … SELECT writes the current viewer, body, optional photo and optional club. A group post requires a matching membership inside the statement. A stale membership can yield zero inserted rows even if the form was visible earlier.",
          src(
            "server/modules/posts.ts",
            "select ${me},${body},${local.photo",
            5,
            "members",
            1,
          ),
        ),
        step(
          "Apply the result after SQL succeeds",
          "The live plugin awaits the query and checks rowCount. A zero result becomes an Invalid notice. On success it schedules refreshes, merges the local changes and renders a response with the matching acknowledgement.",
          src("server/live.ts", "const result ", 17, "ack: p.seq"),
        ),
        step(
          "Read the stored row from terminal B",
          "Query the latest matching post. Compare author 1 and body with the browser. Write down the returned ID. Open /post/ followed by this ID in Mira’s window and reload it.",
          db(
            "select id, author, body, created from posts where body='Orbit lab 01' order by id desc limit 1;",
          ),
          "Submit a spaces-only body without a photo. Orbit should show a notice and keep the form available. No extra post should appear.",
        ),
      ],
      "The row exists in PostgreSQL, the same ID opens a permalink and the response acknowledges the form. You can identify each step if a later write fails.",
    ),
    chapter(
      live,
      "refresh",
      "Patch two browsers independently",
      "Keep a second viewer current while protecting the work already in their browser. Compare a public reaction with a private bookmark.",
      [
        step(
          "Set up the experiment",
          "Open the same feed in both sessions. Type Unsent draft in Alex’s composer. As Mira, like the post you published. Inspect the event sent by Mira and the blocks received by Alex.",
          src("views/feed.pavlus", "div.reactions", 7, "like(p.id)"),
        ),
        step(
          "Toggle a row in one statement",
          "The same handler covers like and save. First remove the matching row if present. Insert only if nothing was removed. Return whichever action changed the table. The unique constraint covers competing inserts.",
          src("server/modules/posts.ts", 'case "save":', 13, "removed"),
          "A retry of a toggle can reverse the first action. After an uncertain connection failure, check the stored state before repeating it.",
        ),
        step(
          "Choose the refresh audience",
          "A like has a public count. A save limits other refreshes to connections for the same viewer. refresh skips the origin, unjoined clients and already queued refreshes. The initiating connection receives its own render.",
          src("server/live.ts", "function refresh(", 16, "only.includes"),
          "Save that same post as Mira. Open /saved in each browser. Restricting refreshes reduces work. The viewer-specific SQL filter controls which data a reader can see.",
        ),
        step(
          "Compute changes per connection",
          "Each viewer gets a fresh model compared to their own previous regions. A changed identity sends replacement HTML. A stable identity calls view.diff and sends only nonempty patch collections. The two browsers can receive different changes for the same write.",
          src(
            "server/render.ts",
            "next.forEach((r, i) => {",
            11,
            "livePatches",
          ),
        ),
        step(
          "Protect new input",
          "The sender’s acknowledgement releases the form. A reset is conditional on the values still matching what was sent. Alex’s unsent form receives no reset for Mira’s reaction. Check that the draft and cursor survived.",
          src(client, "if (frame.ack) ", 9, "sent.data"),
        ),
        step(
          "Compare the stored facts",
          "Look at Mira’s latest reactions. The same post can have both kinds. Toggle Save again and repeat the query. The like should be unaffected.",
          db(
            "select post, kind, created from reactions where who=2 order by created desc limit 8;",
          ),
        ),
      ],
      "Alex sees the shared like count and keeps his draft. Only Mira sees her bookmark. Use the Orbit walkthrough above to inspect both sets of patches side by side.",
    ),
    chapter(
      live,
      "pagination",
      "Bound a growing feed",
      "Render an initial eight posts and fetch further rows without allowing a long session to accumulate thousands of DOM nodes.",
      [
        step(
          "Read one extra row",
          "The visible limit starts at eight. Query nine IDs in descending order. The ninth entry is evidence that another page exists. Render only the first eight.",
          db("select id, author from posts order by id desc limit 9;"),
        ),
        step(
          "Increase the local limit",
          "Press Load more posts. The more message adds eight to local.limit up to 96. This expands the current window and reads it again. It does not insert data into posts.",
          src("server/modules/posts.ts", "switch (m.id)", 5, "96"),
        ),
        step(
          "Keep the reply list bounded too",
          "Opening comments expands one post. Orbit reads the latest 60 replies for that post, then reverses them for chronological display. Posts that are closed do not need a replies query.",
          src("server/models.ts", "const expanded ", 7, "limit 60"),
        ),
        step(
          "Advance a cursor",
          "At the cap, use the last visible post ID as before. Preserve the active path and query filters. A subsequent page adds p.id < before so the cursor row itself does not repeat.",
          src("server/models.ts", "if (posts.length)", 5, "before"),
          "Visit /?before=100. Each displayed post should have an ID below 100. Open a permalink to confirm. Compare with /?tab=friends&before=100.",
        ),
        step(
          "Design for a moving feed",
          "Compare the two template branches. One requests a larger window, the other navigates. A newly inserted row can move older entries out of the visible window. Keying by post ID keeps the remaining rows associated with the right people.",
          src("views/feed.pavlus", "if more", 5, "older"),
        ),
      ],
      "From the seed feed you can grow the list to 96, follow Older posts and see the next window start below the previous last ID.",
    ),
    chapter(
      feed,
      "starter",
      "Start a feed in a new folder",
      "Build a small version of Orbit using the existing HTTP server, schema, router and Live plugin. You’ll write the model, templates and posts child yourself. Start with Node.js 24, Docker Compose and npm ci at the repository root. This chapter and the next two form one exercise.",
      [
        step(
          "Create a working copy",
          "Stop terminal A with Ctrl+C. Keep the local Orbit database. Create a fresh output/orbit-lab directory from the repository root. This command stops if the folder already exists. Keep your previous work if you are repeating the exercise.",
          shell(`mkdir -p output && mkdir output/orbit-lab &&
cp -R applications/orbit/{server,public,compose.yaml,tsconfig.json} output/orbit-lab/ &&
mkdir output/orbit-lab/views`),
          "Use this copy only for the next three chapters. It shares the local demo volume and port with Orbit. A post saved here will also appear in the full app.",
        ),
        step(
          "Build the small client",
          "Use the copied Vite build script from the lab directory. The subshell returns you to the repository root afterward. Leave the existing domain, rendering and database files in place.",
          shell("(cd output/orbit-lab && node server/build.ts)"),
        ),
        step(
          "Give the shell a home link",
          "Create the top region in the new views folder. Its input will come from shell in the model you write next. Display the numeric viewer so you can easily distinguish your two browser windows.",
          labFile("views/top.pavlus"),
        ),
        step(
          "Fill the remaining slots",
          "The renderer expects side, rail and player on every page. For now each gets an empty element. The existing document still supplies Orbit’s stylesheet and layout.",
          shell(`for slot in side rail player; do
  printf 'div\\n' > "output/orbit-lab/views/$slot.pavlus"
done`),
        ),
        step(
          "Handle unknown pages",
          "Create an empty view. The HTTP visitor interprets the name empty as a 404. Give visitors a real link back to the feed. Keep the server stopped until the next chapter.",
          labFile("views/empty.pavlus"),
        ),
      ],
      "Your lab contains a built dist/live.js, the server directory and five new view files. The original applications/orbit source files are unchanged.",
    ),
    chapter(
      feed,
      "feed-read",
      "Write the model and template",
      "Implement two routes in the lab. The home page shows eight recent posts. Each permalink loads one post by ID. Every other address gets an unavailable page.",
      [
        step(
          "Write the whole page model",
          "Replace the copied server/models.ts in the lab with this file. Keep model’s three parameters because the same HTTP and Live callers use it. The small exercise leaves presence unused. A parameterized condition chooses the home feed, a single post or no rows.",
          labFile("server/models.ts"),
          "Trace the result for /post/1213. The server uses identity to choose between patching the same page and replacing it on navigation. A missing row on a detail screen selects empty.",
        ),
        step(
          "Create the feed view",
          "Create views/feed.pavlus under the lab folder. The loop works for both routes. Link each row to its own ID. Keep the indentation under if home because you’ll add the composer there next.",
          labFile("views/feed.pavlus"),
        ),
        step(
          "Compile and serve the lab",
          "Run the checks at the repository root. The copied main.ts uses its own Compose file with the same project name as Orbit. Only one Node process should listen on port 5201.",
          shell(
            "npx tsc --noEmit -p output/orbit-lab\nnode output/orbit-lab/server/main.ts",
          ),
        ),
        step(
          "Test both entrances",
          "Visit http://127.0.0.1:5201/ and click View post. Reload the resulting URL. Check the same page with curl from terminal B. Replace 1213 with an existing post ID if needed.",
          shell(
            "curl -sS http://127.0.0.1:5201/post/1213 | grep -o '<title>[^<]*'\ncurl -si http://127.0.0.1:5201/friends | head -1",
          ),
          "The full router understands /friends. Your smaller model returns 404 for that address until you implement a friends screen.",
        ),
      ],
      "The lab shows the eight newest posts, displays just one on its permalink and lets you return home with the Orbit link.",
    ),
    chapter(
      feed,
      "feed-write",
      "Wire your first live write",
      "Finish the lab by writing a form and a posts child. Use the existing Live plugin to persist a new row and refresh other viewers.",
      [
        step(
          "Add the composer",
          "Stop the lab process. Inside the lab’s views/feed.pavlus, insert this block directly after the indented h1 Recent posts, before else. Preserve the two spaces before form. A post detail page should have no composer.",
          block("output/orbit-lab/views/feed.pavlus", composer),
        ),
        step(
          "Implement the child",
          "Replace the lab’s server/modules/posts.ts with this complete handler. The real Session routes publish to this file on the home page. Let line reject whitespace. Take the author from s.viewer. Returning the effect leaves database execution to the existing live plugin.",
          labFile("server/modules/posts.ts"),
        ),
        step(
          "Run the new version",
          "Restart the lab. Open the home page as Alex and /demo/2 in the separate private browser. Verify that the top bars display viewer 1 and viewer 2.",
          shell(
            "npx tsc --noEmit -p output/orbit-lab\nnode output/orbit-lab/server/main.ts",
          ),
        ),
        step(
          "Test a write and a patch",
          "Type a draft in Mira’s window. As Alex submit Hello from my feed. Both windows should receive the newest post. Only Alex’s form should reset. Verify the inserted author independently.",
          db(
            "select id, author, body from posts where body='Hello from my feed' order by id desc limit 1;",
          ),
        ),
        step(
          "Return to the full implementation",
          "Stop the lab process. Compare the small handler with the original. Find the places where Orbit adds attachment handling, group membership and editor state. Restart the full app in terminal A.",
          shell(
            "diff -u output/orbit-lab/server/modules/posts.ts applications/orbit/server/modules/posts.ts\nnpm run dev -w orbit",
          ),
        ),
      ],
      "Your published text appears in the full Orbit feed. The local database preserved the post across the switch between the two Node applications.",
    ),

    chapter(
      features,
      "editing",
      "Edit, reply and delete",
      "Use the post from the publish chapter. Compare local editing controls with operations that change a shared record.",
      [
        step(
          "Expose editing to the author",
          "The model sets own from the author ID. The template shows edit and delete controls only for the owner. The bookmark button stays available to both viewers.",
          src("views/feed.pavlus", "if p.own", 7, "p.own"),
        ),
        step(
          "Open the editor, then commit",
          "The edit message records a post ID locally. Only update returns SQL. Both the viewer and the post ID must match in the WHERE clause. Rename your sample post to Orbit lab 02 and inspect it as Mira.",
          src("server/modules/posts.ts", 'case "edit":', 9, "update posts"),
        ),
        step(
          "Separate expansion from reply",
          "Click Comments to change local.expanded. Send one reply as Mira. The handler validates a maximum of 600 characters and inserts with the sender from the session. The response keeps that discussion open.",
          src(
            "server/modules/posts.ts",
            'case "comment": ',
            9,
            "insert into replies",
          ),
        ),
        step(
          "Check the relationship",
          "Look up the new text and the joined reply. If there are multiple practice rows, compare the ID you noted during publish.",
          db(
            "select p.id, p.author, r.author as reply_by, r.body from posts p left join replies r on r.post=p.id where p.body='Orbit lab 02';",
          ),
        ),
        step(
          "Try cancellation first",
          "Choose Delete on your own practice post, then Cancel. The first click only records a pending ID. A confirmation must match that ID before deletion, and SQL still checks authorship. Delete only the practice row if you want to test the cascade.",
          src(
            "server/modules/posts.ts",
            'case "remove":',
            9,
            "delete from posts",
          ),
        ),
      ],
      "Mira can reply to Alex’s post while only Alex can edit it. Cancelling leaves the stored row untouched.",
    ),
    chapter(
      features,
      "social",
      "Add profiles and communities",
      "Reuse one social child across several pages. Follow how the same effect shape can update data, change location or close a creation form.",
      [
        step(
          "Connect settings to an account",
          "Open /settings. The form fields map to name, city, bio and cover. Record the original city, change it and submit. The selected cover is a name from Orbit’s photo library.",
          src(
            "views/settings.pavlus",
            "form.card.pad.stack(@submit.prevent=profile)",
            13,
            "profile",
          ),
        ),
        step(
          "Redirect after the write",
          "The profile handler validates the fields, targets the current viewer and returns a profile URL. Only a successful query moves the user to /u/ followed by their ID. Change the city back to the original value.",
          src(
            "server/modules/social.ts",
            'case "profile":',
            5,
            "update people",
          ),
        ),
        step(
          "Send and accept a request",
          "Use /friends?tab=discover to pick a person who is not yet a friend. Open that identity separately and visit /friends?tab=requests. The accept query checks the recipient and the pending flag.",
          src("server/modules/social.ts", 'case "connect":', 10, "recipient"),
        ),
        step(
          "Create a community and join it",
          "Use /groups to create a sample community. The SQL inserts a club, takes its generated ID and adds its creator as a member in the same statement. Open /groups?tab=mine and publish to the group.",
          src(
            "server/modules/social.ts",
            'case "new":',
            9,
            "insert into members",
          ),
        ),
        step(
          "Reuse the pattern for events",
          "Create a sample gathering on /events. The handler validates the timestamp and interprets it in UTC. The insert also enrolls the host. A later RSVP adds a row to guests.",
          src("server/modules/social.ts", 'case "outing": ', 14, "guests"),
        ),
        step(
          "Mark activity as read",
          "Visit /activity after another viewer likes one of your posts. Mark the activity read and inspect the database. The timestamp is per viewer so Orbit need not rewrite each activity item.",
          db("select who, since from seen order by since desc;"),
        ),
      ],
      "Find one social action that navigates, one that inserts two related rows and one that changes only the current viewer’s read marker.",
    ),
    chapter(
      features,
      "messages",
      "Build a private conversation",
      "Use the URL to choose the other person. Store each message once, then present the same conversation from two perspectives.",
      [
        step(
          "Open the two ends of the thread",
          "As Alex visit /messages/2. As Mira visit /messages/1. Both screens refer to the same pair of people. The number in each URL is the peer. The server rejects a conversation with yourself or a missing user.",
          src("server/models.ts", 'if (area === "messages") ', 7, "person(id)"),
        ),
        step(
          "Read both directions together",
          "The conversation index uses the smaller and larger participant IDs. Use those expressions in the query so sent and received letters share one stream. Read the newest 100, then reverse for display.",
          src("server/models.ts", "const messages ", 5, "greatest"),
        ),
        step(
          "Bind the composer",
          "The form supplies a body. The browser thread plugin handles Enter to send and Shift+Enter to insert a line break. The loop above it uses the letter ID so two identical messages still have separate identities.",
          src("views/inbox.pavlus", "for m in messages ", 8, "send"),
        ),
        step(
          "Derive both participants on the server",
          "Use the connection for the sender and page.id for the peer. Check the message length and return a change with privateTo set to both people. Send a sample line from Alex and reply as Mira.",
          src(
            "server/modules/inbox.ts",
            "export default function inbox(",
            10,
            "privateTo",
          ),
        ),
        step(
          "Observe unread state",
          "Navigate Mira away from the conversation. Send another line and query the database. Return Mira to /messages/1 and repeat. Rendering the live thread marks unseen inbound letters as seen.",
          db(
            "select id, sender, recipient, seen, body from letters where least(sender,recipient)=1 and greatest(sender,recipient)=2 order by id desc limit 4;",
          ),
        ),
      ],
      "Both windows show the same ordered letters with opposite own-message styling. Opening the recipient’s thread changes the stored seen flag.",
    ),

    chapter(
      features,
      "plugins",
      "Load photo and audio plugins",
      "Add browser behavior only where a page needs it. Compare a file upload with a track that continues playing as you navigate.",
      [
        step(
          "Select plugins from the current model",
          "Open the Network panel before visiting /photos. A photo picker requests upload and a lightbox requests gallery. The frame carries names. The JavaScript chunks come from the browser’s local loader map.",
          src("server/models.ts", "const plugins ", 6, "upload"),
        ),
        step(
          "Send bytes over HTTP",
          "Choose a small sample JPEG or PNG and inspect POST /upload. The HTTP handler checks origin, byte length, the file signature and the reported type. It stores bytes with an owner and returns a random reference.",
          src("server/photos.ts", "const bytes ", 17, "insert into uploads"),
          "Inspect the 201 reply. Find the reference in the subsequent attach packet. Treat the size and signature checks as demo validation.",
        ),
        step(
          "Check ownership before attaching",
          "The posts handler validates the format and returns a SELECT restricted to this viewer. A zero-row result prevents the local photo from being set. Publishing later stores the reference on the post.",
          src("server/modules/posts.ts", 'case "attach": ', 13, "owner_id"),
        ),
        step(
          "Keep audio alive across navigation",
          "Play a track on /music, then open a profile. play sets a connection-level field, show includes the player plugin while a track exists and the player region survives the route change. Favorite is a separate SQL operation.",
          src(
            "server/modules/music.ts",
            "export default function music(",
            13,
            "favorite",
          ),
        ),
        step(
          "Test leaving before a chunk arrives",
          "In DevTools, throttle the network and disable cache. Open a conversation and immediately navigate away. The runtime compares the visit captured before import with the current active list. A stale completion cannot install its plugin. Restore your network settings afterward.",
          src(client, "const visit ", 16, "visit !== active"),
        ),
      ],
      "You can identify the HTTP upload, socket reference and dynamic module request separately. Navigating away from a thread removes its behavior while music can continue.",
    ),
    chapter(
      features,
      "recovery",
      "Handle delays and reconnects",
      "Test the gap between a click and its acknowledgement. A browser can disconnect after the database commits but before the reply arrives.",
      [
        step(
          "Serialize work per connection",
          "Queue each packet behind the previous one. This keeps a slow render from overtaking a newer action for that connection. Separate viewers can still issue competing database writes.",
          src("server/live.ts", "function run(", 14, "pending"),
        ),
        step(
          "Bound the backlog",
          "The server checks the pending count before queuing more packets. At 32 it closes the connection with code 1013. Invalid JSON gets a notice. A rejected user action can carry an acknowledgement so its form can be used again.",
          src(
            "server/live.ts",
            '} else if (m.id === "ws.message") ',
            16,
            "1013",
          ),
        ),
        step(
          "Retain only resumable state",
          "A disconnected idle connection can keep state and previous regions for 30 seconds. The parked map holds up to 128 entries. On rejoin the token, expiry, viewer and URL must match.",
          src(
            "server/live.ts",
            "async function processPacket(",
            19,
            "old.expires",
          ),
        ),
        step(
          "Test the two outcomes",
          "Type a draft, disconnect briefly and reconnect. Compare that with restarting Node, which loses the in-memory sessions. A full region replacement may discard unsent input. The browser test forces a socket restart and checks the original node.",
          src("tests/browser.ts", "const reopened ", 8, "reconnect"),
        ),
        step(
          "Resolve uncertain writes",
          "If a connection drops during submission, inspect the stored data before repeating the action. Orbit does not replay pending writes automatically. A production design could give each submission a unique key and enforce uniqueness in the database.",
          db(
            "select id, author, body from posts where author=1 order by id desc limit 3;",
          ),
        ),
      ],
      "Explain why a missing acknowledgement alone cannot tell you whether the write committed. Identify the limits on packet size, queue length and parked sessions.",
    ),
    chapter(
      practice,
      "notes",
      "Add a private notes page",
      "Now edit the app. Add /notes with one short note per demo viewer. Work in a local branch or a separate checkout and use fictional data. Keep the existing code around each insertion.",
      [
        step(
          "Define the storage contract",
          "In server/schema.sql insert this table just before the fixture comment, after people has been defined. Use who as both the primary key and a foreign key. A second save will replace the previous note for that viewer.",
          notes.table,
        ),
        step(
          "Accept the new URL",
          "In server/domain.ts find the array of allowed areas inside route. Insert this entry immediately above the settings entry. Leave the named array unchanged so the page takes no numeric ID.",
          notes.route,
          "The URL is /notes for everyone. Avoid adding another viewer’s number to the route.",
        ),
        step(
          "Select the social child",
          'In feature in the same file, insert this case directly above case "settings". Leave the existing return "social" in place so both cases select the same child.',
          notes.feature,
        ),
        step(
          "Expose the link",
          "In server/models.ts add this row immediately before Saved in the nav array. side.pavlus already loops over nav. The bookmark icon is available in Orbit’s existing icon set.",
          notes.nav,
        ),
        step(
          "Read exactly one viewer’s row",
          "In server/models.ts insert this branch immediately after the missing-page check and before the music branch. Use the existing read and show helpers. An empty field is valid before the first save.",
          notes.model,
        ),
        step(
          "Create the new template",
          "Create applications/orbit/views/notes.pavlus with this entire content. The input reads body from the server model. Its name controls the outgoing form field. The text below the form mirrors the last value read from PostgreSQL.",
          notes.view,
        ),
      ],
      "Before wiring the submit handler, check that route('/notes') will select social, the model filters by me and the new filename matches show. Continue to the next chapter before starting the server again.",
    ),
    chapter(
      practice,
      "save-note",
      "Save and reload the note",
      "Finish the notes feature. You’ll add one handler and one unit test, then check separate viewers in the running app.",
      [
        step(
          "Handle the form message",
          'In server/modules/social.ts insert this case directly above case "profile". The existing switch provides values and me. Validate the text on Node, upsert by viewer and limit other refreshes to that same identity.',
          notes.handler,
          "The result leaves reset unset. Readers should see their saved note in the field. The page model still restricts the SELECT to the current viewer.",
        ),
        step(
          "Write a regression test",
          "In tests/orbit.test.ts paste this test inside the server-owned children describe block, before the first test. The browser supplies a misleading who field. The query must use the viewer from the session and bind the trimmed body.",
          notes.test,
        ),
        step(
          "Compile, test and restart",
          "Stop terminal A with Ctrl+C. Run the checks and restart. Startup executes the new table definition even when seed data already exists. The server compiles the new template when the page first opens.",
          shell(
            "npm run typecheck -w orbit\nnpm test -w orbit\nnpm run dev -w orbit",
          ),
        ),
        step(
          "Verify the first write",
          "Open /notes as Alex. Enter Explore the lake and save. Check the notice, the text beneath the form and the stored row. Reload, change the text and save again. The same row should now contain the new text.",
          db("select who, body from personal_notes order by who;"),
        ),
        step(
          "Verify isolation",
          "Open /notes as Mira. The field starts empty for a new viewer. Save a different note. Navigate away, return as Alex and confirm the first note remains. Then submit spaces as Alex. Validation should leave both rows unchanged.",
          db(
            "select who, count(*) from personal_notes group by who order by who;",
          ),
          "Expect one row for viewer 1 and one for viewer 2. A fresh GET of /notes as Alex must not include Mira’s text.",
        ),
        step(
          "Diagnose a failed step",
          "A 404 suggests the route or model branch is missing. Action unavailable points to the feature selection or handler. A table error often means DDL was added inside the fixture guard. A stale template means Node needs a restart.",
          shell(`git status --short applications/orbit
git diff -- applications/orbit/server applications/orbit/tests
cat applications/orbit/views/notes.pavlus`),
        ),
      ],
      "Each viewer can save, reload and overwrite a single note. You added the URL, table, model, template, message and test using the same architecture as the feed.",
    ),
    chapter(
      practice,
      "testing",
      "Test the complete application",
      "Finish with three layers of evidence. A handler describes the right effect, the compiler produces the right patch and a real second browser sees the result.",
      [
        step(
          "Test a child before starting the server",
          "Use a new Session with a known viewer. Check the SQL parameters and audience. Assert that values supplied by the browser never replace the server’s viewer and that the body stays separate from the SQL text.",
          src("tests/orbit.test.ts", 'it("binds ', 10, "author"),
        ),
        step(
          "Exercise the failure paths",
          "Test a blank post, an invalid key and an overlong message. Add a route case for a path you expect to reject. A missing page and a rejected input are two separate outcomes.",
          src("tests/orbit.test.ts", 'it("rejects ', 14, "1501"),
        ),
        step(
          "Test the view boundary",
          "Render a region, compute its fingerprint and check that an identical join produces no blocks. Try an old version, an unknown event and an event with the wrong key. Check the operation produced after a state change.",
          src("tests/orbit.test.ts", "const prev ", 12, "fingerprint"),
        ),
        step(
          "Run the workspace checks",
          "TypeScript checks the contracts. Vitest runs the handler and rendering tests. Install Playwright’s browser once if necessary. Keep Docker running for the last command, which uses a temporary PostgreSQL container and separate browser contexts.",
          shell(
            "npm run typecheck -w orbit\nnpm test -w orbit\nnpx playwright install chromium\nnpm run test:browser -w orbit",
          ),
        ),
        step(
          "Check more than the screenshot",
          "The browser suite verifies that a reaction changes the count, keeps the original node connected and preserves the draft. It also checks the wire operation. Extend this pattern to test your notes page with two contexts.",
          src("tests/browser.ts", 'await button(b, "Like ', 12, "isConnected"),
        ),
        step(
          "Close the lab",
          "Stop the Node process with Ctrl+C and shut down the Compose service. Keep the named volume if you want to resume. Before using these patterns outside the demo, replace account switching with authentication, review authorization for every read and write, and plan for migrations and cross-process refreshes.",
          shell("npm run db:down -w orbit"),
        ),
      ],
      "You can trace a feature from its URL through a handler and SQL to a browser patch, and you have a repeatable way to verify each boundary.",
    ),
  ];
}

const notes = {
  table: block(
    "server/schema.sql",
    `create table if not exists personal_notes (
  who int primary key references people(id),
  body text not null check (char_length(body) between 1 and 200)
);`,
  ),
  route: block("server/domain.ts", '      "notes",'),
  feature: block("server/domain.ts", '    case "notes":'),
  nav: block("server/models.ts", '    ["notes", "bookmark", "My note"],'),
  model: block(
    "server/models.ts",
    `  if (area === "notes") {
    const [note] = await read<{ body: string }>(
      sql\`select body from personal_notes where who=\${me}\`,
    );
    return show("notes", "My note", { body: note?.body ?? "" });
  }`,
  ),
  view: block(
    "views/notes.pavlus",
    `h1 My note
form.card.pad.stack(@submit.prevent=saveNote)
  label Note
    input(name="body" value=body maxlength="200" required)
  button.btn(type="submit") Save note
if body
  p.card.pad {body}`,
  ),
  handler: block(
    "server/modules/social.ts",
    `    case "saveNote":
      return change(
        { privateTo: [me], notice: "Note saved" },
        sql\`insert into personal_notes(who, body)
            values (\${me}, \${line(values.body, 200)})
            on conflict (who) do update set body=excluded.body\`,
      );`,
  ),
  test: block(
    "tests/orbit.test.ts",
    `  it("saves a note only for the current viewer", async () => {
    const [effect] = await new Session().event(state("/notes"), "saveNote", {
      values: { body: "  Meet Alex  ", who: "2" },
    });
    expect(effect.query).toMatchObject({ params: [1, "Meet Alex"] });
    expect(effect.result).toMatchObject({ privateTo: [1] });
  });`,
  ),
};

export type Book = Awaited<ReturnType<typeof orbitBook>>;
