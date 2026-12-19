import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  initial,
  route,
  Session,
  type Result,
} from "../../../applications/orbit/server/domain.ts";
import {
  bound,
  changes,
  template,
} from "../../../applications/orbit/server/render.ts";
import { bundle } from "./bundle.ts";
import { asset } from "./components.ts";
import { highlighted } from "./highlight.ts";
import { chrome } from "./page.ts";

const app = "applications/orbit/";
const root = resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(resolve(root, app, file), "utf8");

// The lesson follows the shipped Node app. Fail the build if an excerpt drifts.
function excerpt(file: string, start: string, end = start) {
  const lines = read(file).split("\n");
  const from = lines.findIndex((line) => line.includes(start));
  const to = lines.findIndex((line, i) => i >= from && line.includes(end));
  if (from < 0 || to < 0)
    throw Error(`Missing Orbit source in ${file} at ${start}`);
  const snippet = lines.slice(from, to + 1);
  const indent = Math.min(
    ...snippet.filter(Boolean).map((line) => line.search(/\S/)),
  );
  return {
    file,
    from: from + 1,
    code: snippet.map((line) => line.slice(indent)).join("\n"),
  };
}

const setup = [
  excerpt(
    "server/server.ts",
    "const server = createServerApp",
    "const address =",
  ),
  excerpt("server/schema.sql", "create table if not exists reactions", ");"),
  excerpt("server/render.ts", "const source = readFileSync", "compiled.set("),
  excerpt("server/runtime.ts", "import { startLive", "startLive();"),
];
const steps = [
  excerpt("server/domain.ts", "async activate(name:", "this.dispatch("),
  excerpt(
    "server/modules/posts.ts",
    'case "save":',
    "select post from removed union all select post from added",
  ),
  excerpt(
    "server/live.ts",
    "if (effect.query)",
    "refresh(c.conn, result.privateTo)",
  ),
  excerpt("server/render.ts", "if (r.key !==", "if (patches.length)"),
  excerpt(
    "../../framework/client/src/live/patch.ts",
    'case "text":',
    "start.nextSibling.nodeValue =",
  ),
];
const post = 1213;
const viewer = 2;
const feed = template("feed");
const regions = (liked: boolean, saved: boolean, likes: number) => [
  {
    slot: "page",
    key: "feed",
    view: feed,
    state: { posts: [{ id: post, user: {}, liked, saved, likes }] },
  },
];

// The read after the SQL write is simulated. Derive packet validation, effects
// and per-viewer DOM operations from the same functions Orbit uses at runtime.
async function trace(event: "like" | "save") {
  const packet = { id: "event", event, key: post };
  if (!bound(regions(false, false, 7), event, post))
    throw Error("Missing Orbit binding for " + event);
  const session = new Session();
  const [effect] = await session.event(
    { viewer, page: route("/"), local: initial() },
    event,
    { key: post, values: {} },
  );
  const result = effect.result as Result;
  const query = effect.query as { sql: string; params: unknown[] };
  const patches = [false, true].map((active) => {
    const model = (on: boolean, actor: boolean) =>
      regions(
        actor && event === "like" && on,
        actor && event === "save" && on,
        7 + Number(event === "like" && on),
      );
    const diff = (actor: boolean) =>
      changes(model(!active, actor), model(active, actor)).map((block) => {
        if (!("patches" in block))
          throw Error("A reaction must not replace the page");
        return block;
      });
    return {
      Mira: diff(true),
      Alex: result.privateTo?.includes(1) === false ? [] : diff(false),
    };
  });
  const click =
    event === "like"
      ? excerpt("views/feed.pavlus", "@click=like(", "| {p.likes}")
      : excerpt("views/feed.pavlus", "@click=save(", "bookmark");
  return {
    sources: [
      ...setup,
      click,
      ...steps.slice(0, -1),
      event === "like"
        ? steps.at(-1)!
        : excerpt(
            "../../framework/client/src/live/patch.ts",
            'case "attr":',
            "removeAttribute(p.name)",
          ),
    ],
    packet,
    effect,
    query,
    patches,
  };
}

export async function orbitData() {
  return { like: await trace("like"), save: await trace("save") };
}
export type OrbitData = Awaited<ReturnType<typeof orbitData>>;

export async function orbitPage() {
  const client = await bundle("frontend/orbit.ts");
  const media = (file: string) =>
    "data:image/jpeg;base64," +
    readFileSync(resolve(root, app, "public/media", file + ".jpg")).toString(
      "base64",
    );
  const data = JSON.stringify(await orbitData()).replaceAll("<", "\\u003c");
  return chrome({
    title: "Build Orbit with Pavlus",
    description:
      "Build a live social feed using Pavlus, Node.js and PostgreSQL. Follow a like or a private save through two browser sessions.",
    active: "orbit",
    body: `<main class="wrap orbit">
      <div class="orbit-title">
        ${read("public/mark.svg").replace("<svg ", '<svg aria-hidden="true" ')}
        <h1>Build Orbit with Pavlus</h1>
        <details><summary>Run locally</summary>
          <div>From the Pavlus repository root, with Node.js 24 and Docker Compose running
          <pre>${highlighted("Terminal", "npm ci\nnpm run dev -w orbit")}</pre>
          Open <a href="http://127.0.0.1:5201/">Alex’s feed</a> and <a href="http://127.0.0.1:5201/demo/2">Mira’s feed</a> in separate browser profiles.
          <a href="https://github.com/rysev-a/pavlus/tree/main/applications/orbit">Browse the project ↗</a></div>
        </details>
      </div>
      <p class="orbit-lead">Like or save the photo as Mira. See what changes in Alex’s feed while he writes a draft. <a href="orbit-guide.html">Read the full build guide →</a> · <a href="workshop.html">Create a user in the live workshop →</a></p>
      <div id="orbit-demo"></div>
      <p class="orbit-note">Offline example · The walkthrough uses Orbit’s real posts handler and template diff with simulated database results.</p>
      <script type="application/json" id="orbit-traces">${data}</script>
    </main>`,
    css:
      asset("orbit.css") +
      `
      .orbit .lake { background-image:url(${media("lake")}) }
      .orbit .mira { background-image:url(${media("mira")}) }
      .orbit .alex { background-image:url(${media("alex")}) }`,
    scripts: client.scripts,
  });
}
