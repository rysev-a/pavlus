// Reproduce the GET /projects success path at build time. No sockets or
// database are opened. Only the click, HTTP context and SQL rows are fixtures.
import { readFileSync } from "node:fs";
import { app } from "../../../applications/flow-example/backend/app.ts";
import { routes } from "../../../applications/flow-example/backend/routes.ts";
import {
  Projects,
  type State,
} from "../../../applications/flow-example/frontend/Projects.ts";
import { compileToView } from "../../../framework/client/src/compiler/mod.ts";
import { applyChange } from "../../../framework/core/src/store.ts";
import { ok } from "../../../framework/server/src/ctx.ts";
import { flow } from "../../../framework/server/src/testing/flow.ts";

export const listTemplate = readFileSync(
  new URL(
    "../../../applications/flow-example/frontend/projects.pavlus",
    import.meta.url,
  ),
  "utf8",
);

export function runtimeExample() {
  const component = new Projects(compileToView(listTemplate));
  const [request] = component.load();
  const http = { method: "GET", path: request.url };
  const ctx = { rid: "demo00000042", conn: "http" };
  const server = flow(app, { routes });
  const [query] = server.send({ id: "http.request", payload: http, ctx });
  if (
    query?.plugin !== "pg" ||
    query.type !== "query" ||
    typeof query.sql !== "string" ||
    typeof query.replyTo !== "string"
  )
    throw new Error("Expected GET /projects to produce a SQL query");
  const rows = [
    {
      id: 7,
      name: "Flow Studio",
      updated_at: "2026-09-12T10:00:00Z",
    },
    {
      id: 4,
      name: "Visual Builder",
      updated_at: "2026-09-11T12:00:00Z",
    },
  ];
  const reply = ok(
    { replyTo: query.replyTo, ctx: query.ctx },
    { rows, rowCount: rows.length },
  );
  if (!reply || reply.ctx?.rid !== ctx.rid)
    throw new Error("Missing query context");
  const [response] = server.send(reply);
  if (response?.status !== 200 || response.ctx?.rid !== ctx.rid)
    throw new Error("Missing projects response");
  const data = response.json as { projects: typeof rows };
  const prev = { projects: [] };
  const [change] = component.loaded(
    { id: request.onSuccess, payload: { data } },
    prev,
  );
  const next = applyChange(prev, change) as State;
  const [update] = component.paint({
    id: "paint",
    origin: "store",
    payload: { prev, next },
  });
  if (update.type !== "update") throw new Error("Missing DOM patches");
  const patches = update.patches;
  return {
    request,
    http,
    ctx,
    query,
    reply,
    response,
    change,
    patches,
    rows: data.projects,
  };
}
