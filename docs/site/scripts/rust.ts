import pluginRun from "../../benchmarks/store-plugin.json" with { type: "json" };
import recorded from "../../benchmarks/snapshots.json" with { type: "json" };
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bundle } from "./bundle.ts";
import { asset, render } from "./components.ts";
import { listing } from "./highlight.ts";
import { chrome } from "./page.ts";

const suite = "applications/wasm-suite/";
const server = suite + "server/src/main.rs";
const runtime = "framework/rust/live/browser/";
const boot = runtime + "boot.js";
const live = "framework/client/src/live/mod.ts";

// Keep the source tab tied to the exact branch of the implementation it describes.
function source(file: string, start: string, end = start) {
  const lines = readFileSync(
    resolve(import.meta.dirname, "../../..", file),
    "utf8",
  ).split("\n");
  const first = lines.findIndex((line) => line.includes(start));
  const last = lines.findIndex((line, i) => i >= first && line.includes(end));
  if (first < 0 || last < 0)
    throw Error("Missing excerpt in " + file + ": " + start);
  const excerpt = lines.slice(first, last + 1);
  const indent = Math.min(
    ...excerpt.filter(Boolean).map((line) => line.search(/\S/)),
  );
  return {
    file: file + ":" + (first + 1),
    code: excerpt.map((line) => line.slice(indent)).join("\n"),
  };
}

const traces = [
  {
    label: "Rust · WebSocket",
    server: "Rust server",
    app: "Nodum",
    steps: [
      {
        label: "HTML + model",
        direction: "back",
        kind: "HTTP response",
        title: "Read the thread immediately",
        detail:
          "Rust renders the topic and embeds its JSON model in the HTML. The browser can show the replies while it fetches /live.js, the small script that opens the socket and verifies modules.",
        example: `GET /topic/6-…  →  200 OK

#app            rendered thread
#initial        JSON model
#modules        file → SHA-256
data-build      build digest
data-snapshot   model digest
/live.js        bootstrap`,
        source: source(
          server,
          "let html = browser::render",
          "let scripts = catalog.scripts",
        ),
      },
      {
        label: "join /live",
        direction: "out",
        kind: "WebSocket · JSON",
        title: "Ask for the matching view",
        detail:
          "The URL selects the screen. The build identifies this version of the code. The snapshot identifies the model in the HTML. On a cold visit the browser sends an empty list of cached modules.",
        example: `{
  "id": "join",
  "url": "/topic/6-…",
  "build": "…",
  "snapshot": "…",
  "have": []
}`,
        source: source(
          runtime + "socket.js",
          'id: "join"',
          "have: [...cache.keys()]",
        ),
      },
      {
        label: "thread.wasm + JS",
        direction: "back",
        kind: "WebSocket · JSON + binary",
        title: "Load only the thread and its dependencies",
        detail:
          "Rust announces ten files and sends one gzip binary frame per file, in order. The first six are shared. The thread adds its handler, Wasm view, composer and module loader. The preview code waits until you click Preview.",
        example: `{
  "load": [
    "core.js", "session.js",
    "store.js", "dom.js",
    "events.js", "router.js",
    "thread.js", "thread.wasm",
    "composer.js", "modules.js"
  ]
}`,
        source: source(
          "framework/rust/live/src/lib.rs",
          "let names = files",
          "frames.push(Frame::Binary",
        ),
      },
      {
        label: "render()",
        direction: "browser",
        kind: "Browser · JavaScript + Wasm",
        title: "Activate the thread and keep the HTML",
        detail:
          "The loader checks each SHA-256 against the document before decompressing the bytes. It imports JavaScript and compiles Wasm. The session installs plugins and applies the first update through the store. A render effect tells the DOM plugin to hydrate the page, keeping matching nodes.",
        example: `{
  "screen": {
    "app": "thread.js",
    "view": "thread.wasm",
    "plugins": ["store.js", "dom.js",
                "events.js", "router.js"],
    "local": ["composer.js", "modules.js"]
  },
  "nav": 0, "changes": null, …
}`,
        source: source(boot, "const digest =", "await import(url)"),
      },
      {
        label: "vote(19)",
        direction: "out",
        kind: "WebSocket · JSON",
        title: "Click Helpful on reply 19",
        detail:
          "The template binds the click to vote(r.id). The thread handler returns a ws effect. The events plugin sends the reply key, URL and sequence number. The server can acknowledge this particular click even if other readers vote too.",
        example: `{
  "id": "event", "seq": 1, "nav": 0,
  "url": "/topic/6-…",
  "message": {
    "id": "vote",
    "payload": { "key": 19, "fields": {} }
  }
}`,
        source: source(
          suite + "browser/thread.js",
          'case "vote"',
          'type: "event"',
        ),
      },
      {
        label: "Save effect",
        direction: "server",
        kind: "Rust · Application",
        title: "Decide and save the vote",
        detail:
          "The Rust handler checks that the reply belongs to this topic. It returns a Save effect with the updated votes. The server applies the write and recomputes each connected reader’s model.",
        example: `handle(page, message)
  → toggle(reply, "votes", viewer)
  → Save(updated_reply)

db.apply(id, &page, effects)`,
        source: source(
          suite + "server/src/nodum.rs",
          '"vote" | "accept"',
          'vec![toggle(r, "votes"',
        ),
      },
      {
        label: "changes + ack",
        direction: "back",
        kind: "WebSocket · JSON",
        title: "Replace one reply in the model",
        detail:
          "The first reply changed. The splice starts at index 0, removes one entry and inserts the updated row. The viewer’s score rises from 2 to 3. Other readers get their own liked value.",
        example: `{
  "ack": 1, "nav": 0,
  "changes": {
    "set": {}, "remove": [],
    "splice": [["replies", 0, 1, [
      { "id": 19, "score": 3, "liked": true, … }
    ]]]
  }
}`,
        source: source(
          "framework/rust/live/src/wire.rs",
          "if from + same > 0",
          "continue;",
        ),
      },
      {
        label: "diff() → DOM",
        direction: "browser",
        kind: "Browser · WebAssembly",
        title: "Change the button in place",
        detail:
          "The store merges the changed reply and dispatches store.updated. The session returns a render effect. The DOM plugin passes the next model to Wasm and applies the two button edits returned by diff().",
        example: `[
  ["attr", [1,1,4,0,1,2,0],
   "class", "bare selected"],
  ["text", [1,1,4,0,1,2,0],
   "↑ Helpful · 3"]
]`,
        source: source(
          runtime + "dom.js",
          "if (previous !== next)",
          'JSON.parse(invoke(wasm, "diff"',
        ),
      },
    ],
  },
  {
    label: "TypeScript · Plugin",
    server: "Node.js server",
    app: "Orbit",
    steps: [
      {
        label: "HTML + live.js",
        direction: "back",
        kind: "HTTP response",
        title: "Start the Orbit client",
        detail:
          "This example uses the Node.js version of Orbit. Its server renders the feed. The browser runs startLive() with a local table of optional features. Gallery code can wait until someone opens a photo.",
        example: `import { startLive } from "@pavlus/client/live"

startLive()`,
        source: source(
          live,
          "export function startLive(",
          'endpoint = "/live"',
        ),
      },
      {
        label: "join /live",
        direction: "out",
        kind: "WebSocket · JSON",
        title: "Identify the initial page",
        detail:
          "Orbit sends the URL and a fingerprint of the rendered regions. The server can leave matching regions in place. It keeps the templates and computes DOM patches on the server.",
        example: `{
  "id": "join",
  "url": "/",
  "version": "…"
}`,
        source: source(live, 'case "open":', 'ws.send("live", { id: "join"'),
      },
      {
        label: "Open photo",
        direction: "out",
        kind: "WebSocket · JSON",
        title: "Send the photo key",
        detail:
          "A click on a photo in the feed triggers the view binding. The live client reads the event name and key from the rendered button and sends them to Orbit.",
        example: `{
  "id": "event",
  "event": "view",
  "key": "lake"
}`,
        source: source(
          live,
          "const [event, key] = JSON.parse(el",
          'emit({ id: "event", event, key }',
        ),
      },
      {
        label: "plugins: [gallery]",
        direction: "back",
        kind: "WebSocket · JSON",
        title: "Request a plugin by name",
        detail:
          "The server opens the viewer and sends the page changes in blocks. The plugins array names the features active on this page. Only the name gallery travels in that array.",
        example: `{
  "blocks": [ … ],
  "plugins": ["gallery"],
  "title": "Feed · Orbit",
  "resume": "…"
}`,
        source: source(
          "applications/orbit/server/live.ts",
          "send(c, {",
          "plugins: m.plugins,",
        ),
      },
      {
        label: "Look up gallery",
        direction: "browser",
        kind: "Browser · Loader",
        title: "Choose a registered import",
        detail:
          "The client checks its own loader table and ignores unknown names. A first request starts the import. Concurrent requests share the same promise.",
        example: `gallery: () => import("./gallery.ts")

if (!Object.hasOwn(loaders, name))
  continue`,
        source: source(live, "for (const name of active)", "loaders[name]()"),
      },
      {
        label: "GET gallery-….js",
        direction: "out",
        kind: "HTTP request",
        title: "Fetch the JavaScript chunk",
        detail:
          "The bundler turns the local import into a request for a JavaScript file. A browser cache hit can satisfy the request. The script URL comes from the client build.",
        example: `GET /gallery-….js HTTP/1.1`,
        source: source(
          "applications/orbit/server/server.ts",
          "for (const name of await readdir",
          '"text/javascript"',
        ),
      },
      {
        label: "JavaScript",
        direction: "back",
        kind: "HTTP response",
        title: "Install the active plugin",
        detail:
          "After the chunk loads, the client calls the exported factory. app.use() registers the resulting plugin. Its init hook installs keyboard and zoom listeners for the photo viewer.",
        example: `pending.then((m) => {
  if (signal.aborted || visit !== active) return
  if (!installed.has(name))
    installed.set(name, app.use(name, m.default()))
})`,
        source: source(live, "loaded.set(", "app.use(name, m.default())"),
      },
      {
        label: "paint",
        direction: "browser",
        kind: "Browser · Effect",
        title: "Focus the photo viewer",
        detail:
          "If gallery is still active, the runtime sends a paint effect. The plugin focuses the close button. Later updates can paint again using the registered instance.",
        example: `app.perform({
  plugin: "gallery",
  type: "paint"
})`,
        source: source(live, "visit !== active", "app.perform(paint)"),
      },
    ],
  },
];

export type Traces = typeof traces;

async function staticGuide() {
  const cwd = resolve(import.meta.dirname, "../static-rust");
  const cargo = (...args: string[]) =>
    execFileSync("cargo", [...args, "--quiet", "--locked"], {
      cwd,
      env: { ...process.env, CARGO_TARGET_DIR: resolve(cwd, "target") },
      encoding: "utf8",
    });
  const build = [
    "build",
    "--lib",
    "--target",
    "wasm32-unknown-unknown",
  ];
  cargo(...build, "--profile", "snapshot", "--features", "snapshot");
  const wasm = readFileSync(
    resolve(cwd, "target/wasm32-unknown-unknown/snapshot/cache_guide.wasm"),
  );
  cargo(...build, "--release");
  const guide: { html: string; scripts: string } = JSON.parse(cargo("run"));
  // Separate, on-demand assets keep the cache example's initial load unchanged.
  const dir = resolve(cwd, "../pavlus-assets");
  const manifest = resolve(dir, "assets.json");
  const files: string[] = JSON.parse(readFileSync(manifest, "utf8"));
  function publish(name: string, bytes: Buffer | string) {
    const file = createHash("sha256").update(bytes).digest("hex") + "-" + name;
    writeFileSync(resolve(dir, file), bytes);
    files.push(file);
    return "./pavlus-assets/" + file;
  }
  const snapshot = publish("snapshot.wasm", wasm);
  const worker = publish(
    "snapshot.js",
    (await bundle("frontend/snapshot-worker.ts")).js,
  );
  writeFileSync(manifest, JSON.stringify(files));
  return { ...guide, snapshot, worker };
}

function comparisons() {
  const sizes = [1000, 10000, 100000];
  const groups = sizes.map((size) =>
    recorded.rows.filter((row) => row.size === size),
  );
  const tests = [
    ["both", "Move + edit"],
    ["toFront", "Last to first + edit"],
    ["toEnd", "First to last + undo edit"],
    ["edit", "Edit only"],
    ["same", "Unchanged"],
  ] as const;
  return tests.map(([id, label]) => {
    const fastest = groups.map((group) =>
      Math.min(...group.map((row) => row[id])),
    );
    return {
      id,
      label,
      open: id === "both",
      rows: groups[2].toSorted((a, b) => a[id] - b[id]).map(({ name, version }) => ({
        name,
        version,
        times: groups.map((group, i) => {
          const value = group.find((row) => row.name === name)![id];
          return {
            size: sizes[i],
            duration: value,
            ms: value.toFixed(2),
            fastest: value === fastest[i],
          };
        }),
      })),
    };
  });
}

export async function rustPage() {
  const guide = await staticGuide();
  const client = await bundle("frontend/delivery.ts");
  const data = JSON.stringify(traces).replaceAll("<", "\\u003c");
  return chrome({
    title: "Rust, Wasm and WebSockets · Pavlus",
    description:
      "Compare static, hybrid and WebSocket delivery. Measure the browser cache and follow a Nodum vote through the browser and server.",
    active: "rust",
    body:
      render("rust", {
        comparisons: comparisons(),
        pluginMachine: pluginRun.browser + " · " + pluginRun.cpu,
        pluginTimes: pluginRun.rows.map(({ size, json, plugin }) => ({
          count: size.toLocaleString("en-US"),
          jsonTime: json.toFixed(2),
          pluginTime: plugin.toFixed(2),
        })),
        machine: recorded.browser + " · " + recorded.cpu,
        snapshot: guide.snapshot,
        worker: guide.worker,
        binding: listing(
          "thread.pavlus",
          source(suite + "views/templates/thread.pavlus", "@click=vote(r.id)")
            .code,
        ),
        session: listing(
          "session.js",
          source(runtime + "session.js", "const { dispatch, use }", "  });")
            .code,
        ),
        child: listing(
          "preview.js",
          readFileSync(
            resolve(
              import.meta.dirname,
              "../../..",
              suite + "browser/preview.js",
            ),
            "utf8",
          ).trim(),
        ),
        handler: listing(
          "thread.js",
          readFileSync(
            resolve(
              import.meta.dirname,
              "../../..",
              suite + "browser/thread.js",
            ),
            "utf8",
          ).trim(),
        ),
        loader: listing(
          "main.ts",
          'import { startLive } from "@pavlus/client/live"\n\nstartLive({ gallery: () => import("./gallery.ts") })',
        ),
        activation: '"plugins": ["gallery"]',
        command: listing(
          "Terminal",
          "rustup target add wasm32-unknown-unknown\nPAVLUS_DELIVERY=websocket ./applications/wasm-suite/run.sh",
        ),
      }).replace(
        '<div id="app"></div>',
        () => '<div id="app">' + guide.html + "</div>",
      ) + `<script type="application/json" id="traces">${data}</script>`,
    css: asset("rust.css") + asset("sort-timings.css"),
    scripts: client.scripts + guide.scripts,
  });
}
