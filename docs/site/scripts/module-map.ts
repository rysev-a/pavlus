import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileTemplate } from "../../../framework/client/src/compiler/mod.ts";
import { callTrace } from "./call-trace.ts";
import { hlPavlus, hlTs } from "./highlight.ts";
import { listTemplate, runtimeExample } from "./runtime-demo.ts";

const app = "applications/flow-example/backend";
const client = "framework/client/src";
const server = "framework/server/src";
const core = "framework/core/src/app.ts";
const dom = client + "/plugins/dom/mod.ts";
const component = client + "/component/mod.ts";
const http = client + "/plugins/http/mod.ts";
const api = server + "/plugins/http/mod.ts";
const pg = server + "/plugins/postgres/mod.ts";
const runtime = server + "/runtime.ts";
const store = client + "/plugins/store/mod.ts";
const projects = app + "/projects.ts";

const example = "applications/flow-example/frontend/Projects.ts";
const compiledTemplate = "compiled-templates/projects.pavlus.js";
const examples: Record<string, string> = {
  [compiledTemplate]: compileTemplate(listTemplate),
};

// Each anchor selects one line, or a run of consecutive lines. The edge
// describes the transfer to the next frame, including returns and async I/O.
type Frame = [string, string, string, ...(string | [string, number])[]];
const frames: Frame[] = [
  [dom, "Click listener", "dispatch", ["this.ctx?.dispatch({", 5]],
  [
    core,
    "dispatch",
    "app",
    ["queue.push(message)", 2],
    ["const msg = queue.shift()", 2],
  ],
  [
    "framework/core/src/handler.ts",
    "toHandler",
    "dispatch",
    "let h = handlers.get(c)",
    "h = (m: Message, st: S)",
  ],
  [
    component,
    "Component.dispatch",
    "load",
    "const own = lookup",
    "const out = own.call",
    "effects.push(...out)",
  ],
  [example, "load", "request", ["http.request({", 6]],
  [
    client + "/plugins/http/helpers.ts",
    "httpEffector.request",
    "↩ effect",
    "request: (options) =>",
  ],
  [
    core,
    "perform",
    "handle",
    "for (const effect of effects) perform(effect)",
    "const plugin = byName.get",
    "plugin.handle(effect, ctx)",
  ],
  [
    http,
    "HTTP plugin",
    "~ GET",
    "handle(effect, ctx)",
    ["const res = await doFetch", 5],
  ],
  [
    api,
    "onRequest",
    "send",
    "function onRequest(",
    'send({ id: "http.request"',
    "const send = (m: Message)",
  ],
  [
    runtime,
    "safeDispatch",
    "dispatch",
    "const safeDispatch =",
    "ctx.dispatch(m)",
  ],
  [
    core,
    "Server dispatch",
    "appFn",
    "queue.push(message)",
    ["const msg = queue.shift()", 2],
  ],
  [
    runtime,
    "appFn",
    "route",
    'if (router && msg.id === "http.request")',
    "const r = dispatchRoute",
    "msg = r.message",
  ],
  [
    server + "/routing.ts",
    "dispatchRoute",
    "~ match",
    "const r = router.match",
    'case "match":',
    "id: r.id",
    "payload: { ...p, params:",
  ],
  [app + "/routes.ts", "Route table", "↩ route ID", '"GET /projects":'],
  [runtime, "Invoke handler", "app", "effects ??= handler(msg,"],
  [app + "/app.ts", "Application", "handle", ["export function app(", 3]],
  [
    projects,
    "projects.list",
    "query",
    ['case "projects.list":', 3],
    'replyTo: "projects.listed"',
  ],
  [
    server + "/plugins/postgres/helpers.ts",
    "pgEffector.query",
    "toQuery",
    ["query: (q, o, params) =>", 6],
  ],
  [
    server + "/plugins/postgres/sql.ts",
    "toQuery",
    "↩ effect",
    ['return typeof q === "string"', 3],
  ],
  [
    core,
    "Perform query",
    "handle",
    "for (const effect of effects) perform(effect)",
    "plugin.handle(effect, ctx)",
  ],
  [
    runtime,
    "Wrapped plugin",
    "handle",
    "function wrap(p:",
    "handle(effect, ctx)",
    "p.handle(effect, mk(",
  ],
  [pg, "Postgres plugin", "runQuery", ['case "query":', 2]],
  [pg, "runQuery", "~ SQL", ["const res = await client.query({", 4]],
  [projects, "PostgreSQL", "~ rows", ["select id, name,", 3]],
  [
    pg,
    "Read result",
    "ok",
    "const payload: PgQueryReply",
    "rows: res.rows",
    "rowCount: res.rowCount",
    "deliver(dispatch, ok(effect, payload))",
  ],
  [
    server + "/ctx.ts",
    "ok → deliver",
    "dispatch",
    ['return typeof effect.replyTo === "string"', 3],
    "if (message) dispatch(message);",
  ],
  [core, "Dispatch reply", "appFn", ["const msg = queue.shift()", 2]],
  [
    runtime,
    "Resume request",
    "handler",
    "function appFn(message:",
    "effects ??= handler(msg,",
  ],
  [projects, "projects.listed", "json", ['case "projects.listed":', 3]],
  [
    server + "/plugins/http/helpers.ts",
    "httpEffector.json",
    "↩ effect",
    ["json: (body, status, extra)", 6],
  ],
  [
    core,
    "Perform response",
    "handle",
    "for (const effect of effects) perform(effect)",
    "plugin.handle(effect, ctx)",
  ],
  [
    api,
    "respond",
    "~ JSON",
    'case "respond":',
    "return respond(conn, rest)",
    "else conn.res.end(r.body)",
  ],
  [
    http,
    "Decode response",
    "dispatch",
    ": await res.json()",
    ["if (res.ok)", 5],
  ],
  [core, "Client dispatch", "app", ["const msg = queue.shift()", 2]],
  [
    component,
    "Component.dispatch",
    "loaded",
    "const own = lookup",
    "const out = own.call",
  ],
  [
    example,
    "loaded",
    "set",
    ["loaded({ payload }:", 2],
    'store.set("projects",',
  ],
  [
    client + "/plugins/store/helpers.ts",
    "storeEffector.set",
    "↩ effect",
    "set: ((...args:",
    ['      plugin: "store",', 5],
  ],
  [
    core,
    "Perform store write",
    "handle",
    "for (const effect of effects) perform(effect)",
    "plugin.handle(effect, ctx)",
  ],
  [
    store,
    "Store plugin",
    "applyChange",
    "if (change(effect, true)",
    "const change = (effect:",
    "const next = applyChange",
  ],
  [
    "framework/core/src/store.ts",
    "applyChange",
    "↩ state",
    "const segs = segments(change.path)",
    ['case "set":', 2],
  ],
  [
    store,
    "Queue paint",
    "~ paint",
    "state = next;",
    ["if (change(effect, true)", 5],
  ],
  [
    core,
    "Drain queue",
    "app",
    "queue.push(message)",
    "if (running) return;",
    ["const msg = queue.shift()", 2],
  ],
  [
    component,
    "Component.dispatch",
    "paint",
    "const own = lookup",
    "const out = own.call",
  ],
  [example, "paint", "diff", ["paint({ payload }:", 3]],
  [
    compiledTemplate,
    "List diff",
    "↩ patches",
    "if (prev.projects !==",
    "insert(index, beforeId)",
    'patches.push({ op: "insert", before: beforeId, nodes: projectNodes',
    "return patches;\n}",
  ],
  [
    dom,
    "DomPlugin.update",
    "~ update",
    "static update(patches:",
    'return { plugin: "dom", type: "update"',
  ],
  [
    core,
    "Perform DOM update",
    "handle",
    "for (const effect of effects) perform(effect)",
    "plugin.handle(effect, ctx)",
  ],
  [
    dom,
    "Apply to browser",
    "",
    "return this.update(effect.target",
    "this.apply(patches, inst)",
    "parent.insertBefore(this.build(",
  ],
];

function excerpt(
  root: string,
  [file, , , ...anchors]: Frame,
  statement: string,
) {
  const source = examples[file] ?? readFileSync(join(root, file), "utf8");
  const lines = source.split("\n");
  let matches = 0;
  const html = anchors
    .map((anchor) => {
      const [needle, count] = typeof anchor === "string" ? [anchor, 1] : anchor;
      const pos = source.indexOf(needle);
      if (pos < 0) throw new Error(`Missing excerpt in ${file}: ${needle}`);
      const first = source.slice(0, pos).split("\n").length - 1;
      const chunk = lines.slice(first, first + count);
      const indent = Math.min(
        ...chunk.map((s) => s.length - s.trimStart().length),
      );
      // Keep multiline strings and comments intact across the excerpt.
      const highlighted = hlTs(
        chunk.map((line) => line.slice(indent)).join("\n"),
      ).split("\n");
      return chunk
        .map((line, i) => {
          const active = line.includes(statement);
          if (active) matches++;
          return `<div${active ? ' class="statement"' : ""}><i>${first + i + 1}</i><code>${highlighted[i]}</code></div>`;
        })
        .join("");
    })
    .join("");
  if (matches !== 1)
    throw new Error(
      `Expected one line matching ${statement} in ${file}, found ${matches}`,
    );
  return html;
}

// Ranges follow the execution trace, so the shared core can appear in both
// runtimes. Domains describe responsibility rather than package ownership.
const domains = [
  { name: "Browser events", end: 3 },
  { name: "Components", end: 5 },
  { name: "HTTP client", end: 8 },
  { name: "HTTP server", end: 12 },
  { name: "Project routes", end: 17 },
  { name: "SQL adapter", end: 23 },
  { name: "PostgreSQL", end: 24 },
  { name: "Query result", end: 26 },
  { name: "Project handler", end: 29 },
  { name: "HTTP response", end: 32 },
  { name: "HTTP client", end: 36 },
  { name: "Project store", end: 41 },
  { name: "View &amp; DOM", end: 48 },
];
const layers = [
  { name: "Frontend", end: 8 },
  { name: "Backend", end: 23 },
  { name: "Database", end: 24 },
  { name: "Backend", end: 32 },
  { name: "Frontend", end: 48 },
];

export function renderModuleMap(root: string) {
  const exampleData = runtimeExample();
  const trace = callTrace(exampleData);
  if (trace.calls.length !== frames.length)
    throw new Error("Trace and code frames differ");
  const width = 460,
    height = 254,
    dx = 610,
    dy = 480;
  const turn = layers[2].end;
  if (frames.length !== turn * 2 || domains.at(-1)?.end !== frames.length)
    throw new Error("Update module map groups to match the trace");
  const column = (i: number) => (i < turn ? i : frames.length - 1 - i);
  const position = (i: number) => [
    column(i) * dx + 50,
    i < turn ? 110 : 110 + dy,
  ];
  const number = (i: number) => String(i + 1).padStart(2, "0");
  const group = (i: number) => domains.find((d) => i < d.end)!;
  const layer = (i: number) => layers.find((l) => i < l.end)!;

  // Compact navigation retains every function and the same step numbers.
  function summary(first: number, last: number) {
    return domains
      .slice(first, last)
      .map((d) => {
        const start = domains[domains.indexOf(d) - 1]?.end ?? 0;
        const children = frames
          .slice(start, d.end)
          .map(
            ([, name], j) =>
              `<button data-step="${start + j}"><span>${number(start + j)}</span>${name}</button>`,
          )
          .join("");
        return `<div class="domain"><h3>${d.name}</h3>${children}</div>`;
      })
      .join("");
  }
  const overview = `
    <div class="lane inbound"><strong>→ Request</strong> Browser click → GET /projects → SQL</div>
    <div class="parent frontend"><h2>Frontend <em>@pavlus/client</em></h2>
      <div class="track inbound">${summary(0, 3)}</div>
      <div class="track outbound">${summary(10, 13)}</div>
    </div>
    <div class="parent backend"><h2>Backend <em>@pavlus/server</em></h2>
      <div class="track inbound">${summary(3, 6)}</div>
      <div class="track outbound">${summary(7, 10)}</div>
    </div>
    <div class="database">
      <svg viewBox="0 0 170 650" aria-hidden="true">
        <path d="M0 165H65Q95 165 95 195V251" fill="none" stroke="#315acb" stroke-width="5"/>
        <path d="M84 240L95 260L106 240Z" fill="#315acb"/>
        <path d="M95 391V460Q95 490 65 490H8" fill="none" stroke="#007963" stroke-width="5"/>
        <path d="M17 479L0 490L17 501Z" fill="#007963"/>
      </svg>
      <button data-step="23">
        <svg viewBox="0 0 64 58" width="56" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
          <ellipse cx="32" cy="12" rx="26" ry="9"/>
          <path d="M6 12v32a26 9 0 0 0 52 0V12M6 28a26 9 0 0 0 52 0"/>
        </svg>
        24 · PostgreSQL
      </button>
    </div>
    <div class="lane outbound"><strong>← Response</strong> DOM update ← JSON ← Project rows</div>`;

  // In the expanded view parent bands enclose domains and their child calls.
  function bands(groups: typeof domains, kind: string) {
    let first = 0;
    return groups
      .map(({ name, end }) => {
        const left = Math.min(column(first), column(end - 1)) * dx;
        const y = first < turn ? 0 : dy;
        const w = (end - first - 1) * dx + width;
        const pad = kind === "runtime" ? 50 : 25;
        const direction = first < turn ? "→" : "←";
        first = end;
        return `<div class="${kind} ${direction === "→" ? "inbound" : "outbound"}" style="--origin:${left + 50 - pad}px;left:var(--origin);top:${y + (kind === "runtime" ? 0 : 50)}px;width:${w + 2 * pad}px">
        <span>${name} ${direction}</span></div>`;
      })
      .join("");
  }
  const nodes = frames
    .map((frame, i) => {
      const [file, name, edge] = frame;
      const [x, y] = position(i);
      const back = i >= turn;
      const color = back ? "#007963" : "#315acb";
      const vertical = i === turn - 1;
      const start = vertical ? width / 2 : back ? 0 : width;
      const end = vertical ? start : back ? width - dx + 4 : dx - 4;
      const top = vertical ? height : height / 2;
      const bottom = vertical ? dy - 4 : top;
      const arrow = !edge
        ? ""
        : `<svg aria-hidden="true">
      <path d="M${start} ${top} L${end} ${bottom}" stroke="${vertical ? "#007963" : color}" stroke-width="3" ${edge.startsWith("~") ? 'stroke-dasharray="7 5"' : ""} marker-end="url(#arrow${back || vertical ? 1 : 0})"/>
      <text x="${(start + end) / 2 + (vertical ? 21 : 0)}" y="${(top + bottom) / 2 + (vertical ? -15 : -21)}" fill="${vertical ? "#007963" : color}" text-anchor="${vertical ? "start" : "middle"}">${edge.replace("~ ", "")}</text>
    </svg>`;
      return `<article data-path="${back ? "← Response" : "Request →"} · ${layer(i).name} / ${group(i).name}" style="left:${x}px;top:${y}px;--accent:${color}">
      ${arrow}<button><b>${number(i)}</b>${name}</button>
      <small>${file}</small><pre>${excerpt(root, frame, trace.calls[i][0])}</pre>
    </article>`;
    })
    .join("\n");
  // Static allowlist only. Only public code used in the example is bundled.
  const sourceFiles = new Set([
    "applications/flow-example/frontend/main.ts",
    "applications/flow-example/frontend/mount.ts",
    "applications/flow-example/frontend/scenario.ts",
    "applications/flow-example/frontend/projects.pavlus",
    "applications/flow-example/backend/schema.sql",
    "applications/flow-example/backend/server.ts",
    ...frames.map(([file]) => file),
  ]);
  const sources = Object.fromEntries(
    [...sourceFiles].sort().map((file) => {
      const code = examples[file] ?? readFileSync(join(root, file), "utf8");
      return [file, (file.endsWith(".pavlus") ? hlPavlus : hlTs)(code)];
    }),
  );
  const editor = readFileSync(
    join(root, "docs/site/scripts/source-editor.html"),
    "utf8",
  );
  const template = readFileSync(
    join(root, "docs/site/scripts/module-map.html"),
    "utf8",
  );
  const player = readFileSync(
    join(root, "docs/site/scripts/runtime-view.html"),
    "utf8",
  );
  const framework = readFileSync(
    join(root, "docs/site/scripts/framework-view.html"),
    "utf8",
  );
  const clickLine =
    listTemplate.split("\n").findIndex((line) => line.includes("@click=load")) +
    1;
  if (!clickLine)
    throw new Error("Missing load binding in the projects template");
  return template
    .replace("/* clickLine */", String(clickLine))
    .replace("<!-- editor -->", () =>
      editor.replace("/* sourceFiles */", () =>
        JSON.stringify(sources).replace(/</g, "\\u003c"),
      ),
    )
    .replace("<!-- runtime -->", () =>
      player.replace("<!-- framework -->", () => framework),
    )
    .replace("/* calls */", () =>
      JSON.stringify(trace).replace(/</g, "\\u003c"),
    )
    .replace("<!-- overview -->", () => overview)
    .replace(
      "<!-- frames -->",
      () => bands(layers, "runtime") + bands(domains, "scope") + nodes,
    )
    .replace(
      "--bounds:0",
      `--w:${(turn - 1) * dx + width + 100}px;--h:${dy + 416}px;--card:${width}px;--height:${height}px`,
    );
}
