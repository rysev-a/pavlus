import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileTemplate } from "../../../framework/client/src/compiler/mod.ts";
import { asset, header, render } from "./components.ts";
import { callTrace } from "./call-trace.ts";
import { highlighted } from "./highlight.ts";
import { importGraph } from "./import-graph.ts";
import { listTemplate, runtimeExample } from "./runtime-demo.ts";

const app = "applications/flow-example/backend";
const client = "framework/client/src";
const server = "framework/server/src";
const host = "framework/debug-panel/engine/host.ts";
const core = "framework/core/src/engine.ts";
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

// The trace supplies the statement. A more specific anchor disambiguates
// common expressions such as dispatch() or the HTTP response effect.
const frames: [file: string, name: string, anchor?: string][] = [
  [dom, "Click listener"],
  [core, "dispatch"],
  [client + "/component/handler.ts", "toHandler"],
  [component, "Component.dispatch"],
  [example, "load"],
  [
    client + "/plugins/http/helpers.ts",
    "httpEffector.request",
    "request: (options) =>",
  ],
  [host, "perform"],
  [http, "HTTP plugin"],
  [api, "onRequest"],
  [runtime, "serverDispatch", "dispatch(m, input)"],
  [host, "Server dispatch"],
  [runtime, "appFn", "const r = dispatchRoute"],
  [server + "/routing.ts", "dispatchRoute"],
  [app + "/routes.ts", "Route table"],
  [runtime, "Invoke handler"],
  [app + "/app.ts", "Application"],
  [projects, "projects.list"],
  [
    server + "/plugins/postgres/helpers.ts",
    "pgEffector.query",
    "toQuery(q, params)",
  ],
  [server + "/plugins/postgres/sql.ts", "toQuery"],
  [host, "Perform query"],
  [runtime, "Wrapped plugin"],
  [pg, "Postgres plugin", "return void runQuery("],
  [pg, "runQuery", "const res = await client.query({"],
  [projects, "PostgreSQL"],
  [pg, "Read result"],
  [server + "/ctx.ts", "ok → deliver", "if (message) dispatch(message);"],
  [host, "Dispatch reply"],
  [runtime, "Resume request"],
  [projects, "projects.listed", "http.json({ projects: rows }"],
  [
    server + "/plugins/http/helpers.ts",
    "httpEffector.json",
    "json: (body, status, extra)",
  ],
  [host, "Perform response"],
  [api, "respond", "else conn.res.end(r.body)"],
  [http, "Dispatch response"],
  [host, "Client dispatch"],
  [component, "Component.dispatch"],
  [example, "loaded", 'store.set("projects",'],
  [
    client + "/plugins/store/helpers.ts",
    "storeEffector.set",
    "set: ((...args:",
  ],
  [host, "Perform store write"],
  [store, "Store plugin", "const next = applyChange"],
  [
    client + "/plugins/store/changes.ts",
    "applyChange",
    "return setAt(state, segs, change.value)",
  ],
  [store, "Queue paint", "dispatch({ id: effect.onSuccess"],
  [core, "Drain queue"],
  [component, "Component.dispatch"],
  [example, "paint"],
  [compiledTemplate, "List diff", "insertRange(first, limit, beforeId, anchorIndex)"],
  [dom, "DomPlugin.update", 'return { plugin: "dom", type: "update"'],
  [host, "Perform DOM update"],
  [dom, "Apply to browser", "parent.insertBefore(batch, ref)"],
];

export const callCount = frames.length;

const json = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

export function renderDataFlow(root: string, scripts: string) {
  const trace = callTrace(runtimeExample());
  if (trace.calls.length !== frames.length)
    throw new Error("Trace and code frames differ");

  // Bundle only public files used by the demo. Never follow arbitrary imports.
  const sourceFiles = new Set([
    "applications/flow-example/frontend/main.ts",
    "applications/flow-example/frontend/mount.ts",
    "applications/flow-example/frontend/scenario.ts",
    "applications/flow-example/frontend/projects.pavlus",
    "applications/flow-example/backend/schema.sql",
    "applications/flow-example/backend/server.ts",
    ...frames.map(([file]) => file),
  ]);
  const sources = new Map<string, string>();
  for (const file of [...sourceFiles].sort())
    sources.set(
      file,
      file === compiledTemplate
        ? compileTemplate(listTemplate)
        : readFileSync(join(root, file), "utf8"),
    );
  const sourcesHtml = Object.fromEntries(
    [...sources].map(([file, code]) => [file, highlighted(file, code)]),
  );
  const locations = frames.map(([file, name, anchor], i) => {
    const code = sources.get(file)!;
    const statement = trace.calls[i][0];
    const start = code.indexOf(anchor ?? statement);
    const at = code.indexOf(statement, code.lastIndexOf("\n", start) + 1);
    if (start < 0 || at < 0 || code.slice(start, at).split("\n").length > 6)
      throw new Error("Missing statement " + statement + " in " + file);
    return { file, name, line: code.slice(0, at).split("\n").length };
  });
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Trace a click through the browser, Node.js and PostgreSQL and inspect each message and effect.">
<title>Pavlus · Data flow</title>
<link rel="icon" href="data:,">
<style>${asset("navigation.css")}${asset("syntax.css")}${asset("data-flow.css")}</style>
<body>
${header("modules.html")}
${render("data-flow")}
<script id="importData" type="application/json">${json(importGraph(sources, locations))}</script>
<script id="sourceBundle" type="application/json">${json(sourcesHtml)}</script>
<!-- live -->
<script id="callData" type="application/json">${json({ ...trace, locations })}</script>
${scripts}
</body></html>`;
}
