import { routes } from "../../../applications/flow-example/backend/routes.ts";
import { dispatchRoute, route } from "../../../framework/server/src/routing.ts";
import type { runtimeExample } from "./runtime-demo.ts";

// Outputs are the handoffs between visible steps, including callbacks and
// effects. Refer to shared payloads by name to avoid embedding repeated JSON.
export function callTrace(sample: ReturnType<typeof runtimeExample>) {
  const { request, http, ctx, query, reply, response, change, patches, rows } =
    sample;
  const incoming = { id: "http.request", payload: http, ctx };
  const match = dispatchRoute(route(routes), incoming);
  if (!("message" in match)) throw new Error("Missing projects route");
  const { plugin, type, ...options } = request;
  const prev = { projects: [] };
  const next = response.json;
  const names = rows.map((r) => r.name);
  const loaded = {
    id: request.onSuccess,
    payload: { status: response.status, data: next },
  };
  const payloads = {
    click: [
      "Click on Load projects",
      { type: "click", target: "Load projects" },
    ],
    load: ["load · click", { id: "load", event: { type: "click" } }],
    invoke: ["Projects.load()", { handler: "load", state: prev }],
    options: ["list · /projects", options],
    request: [plugin + "." + type + " · list", request],
    http: ["GET /projects", http],
    incoming: ["http.request", incoming],
    route: [match.message.id, match.message],
    args: [
      "SQL + reply handler",
      {
        sql: query.sql,
        params: query.params,
        replyTo: query.replyTo,
        onError: query.onError,
      },
    ],
    sql: ["SQL text + parameters", { sql: query.sql, params: query.params }],
    query: ["pg.query · projects", query],
    select: [
      "SELECT … FROM projects",
      { text: query.sql, values: query.params },
    ],
    result: [rows.length + " rows · " + names.join(", "), reply.payload],
    reply: [reply.id, reply],
    body: [
      "projects[" + rows.length + "]",
      { body: next, status: response.status },
    ],
    response: ["http.respond · 200", response],
    json: [
      "200 OK · application/json",
      { status: response.status, body: next },
    ],
    loaded: ["loaded · " + rows.length + " projects", loaded],
    projects: [
      "projects · " + names.join(", "),
      { path: change.path, value: change.value, onSuccess: change.onSuccess },
    ],
    change: ["store.set · projects", change],
    state: ["Next state · " + rows.length + " projects", next],
    paint: [
      "paint · prev + next",
      { id: change.onSuccess, origin: "store", payload: { prev, next } },
    ],
    states: ["Projects · 0 → " + rows.length, { prev, next }],
    patches: [
      patches.length === 1
        ? "1 insert patch"
        : patches.length + " insert patches",
      patches,
    ],
    update: [
      "dom.update · " +
        patches.length +
        (patches.length === 1 ? " patch" : " patches"),
      { plugin: "dom", type: "update", patches },
    ],
    ui: [names.join(" · "), { visibleProjects: names }],
  };
  const client = { runtime: "Browser · V8", component: "Projects" };
  const server = { runtime: "Node.js", ...ctx };
  const pg = { ...server, replyTo: query.replyTo };
  const store = { ...client, path: change.path, onSuccess: change.onSuccess };
  const view = { ...client, view: "projects.pavlus" };
  // Statement in the excerpt, action, local context, outgoing data.
  const calls: [
    string,
    string,
    Record<string, unknown>,
    keyof typeof payloads,
  ][] = [
    [
      "this.dispatch?.(",
      "Turn the DOM click into a load message.",
      { event: "click", target: "Load projects" },
      "load",
    ],
    [
      "queue.push",
      "Queue the message and pass it to the application.",
      { ...client, state: prev },
      "load",
    ],
    [
      "c.dispatch(message, state)",
      "The client adapter calls the component’s dispatch method.",
      client,
      "load",
    ],
    [
      "own.call",
      "Find the handler named by the message ID.",
      { ...client, id: "load" },
      "invoke",
    ],
    [
      "http.request",
      "Ask the HTTP helper to build a request.",
      client,
      "options",
    ],
    [
      'plugin: "http"',
      "Describe the fetch as an effect.",
      { clientId: request.id, onSuccess: request.onSuccess },
      "request",
    ],
    [
      "plugin.handle",
      "Send the effect to the browser HTTP plugin.",
      { ...client, plugin: "http" },
      "request",
    ],
    [
      "await doFetch",
      "Send the GET request and wait for a response.",
      { clientId: request.id, onSuccess: request.onSuccess },
      "http",
    ],
    [
      'send({ id: "http.request"',
      "Assign a server request ID and dispatch the HTTP message.",
      server,
      "incoming",
    ],
    [
      "dispatch(m, input)",
      "Forward the message through the server’s error boundary.",
      server,
      "incoming",
    ],
    [
      "app(message, state)",
      "Run the server application with the current request state.",
      server,
      "incoming",
    ],
    ["dispatchRoute", "Route the incoming HTTP message.", server, "incoming"],
    [
      "router.match",
      "Look up the request method and path in the router.",
      server,
      "http",
    ],
    [
      '"GET /projects"',
      "Resolve the route to a projects.list message.",
      { ...server, route: http.path },
      "route",
    ],
    [
      "handler(msg",
      "Call the application with the routed message.",
      server,
      "route",
    ],
    [
      "handle(msg",
      "Let the projects module handle the message.",
      { ...server, module: "projects" },
      "route",
    ],
    [
      "pg.query",
      "Prepare the query and its success and error handlers.",
      server,
      "args",
    ],
    [
      "toQuery",
      "Pass the SQL and parameters to the query normalizer.",
      pg,
      "sql",
    ],
    [
      "params ??",
      "Normalize the SQL so the helper can return a query effect.",
      pg,
      "query",
    ],
    [
      "plugin.handle",
      "Deliver the query effect to the registered pg plugin.",
      pg,
      "query",
    ],
    [
      "p.handle",
      "Call the database plugin with a protected dispatch function.",
      pg,
      "query",
    ],
    [
      "runQuery",
      "Select the query handler and start the asynchronous read.",
      pg,
      "query",
    ],
    [
      "client.query",
      "Send only the SQL and parameters to PostgreSQL.",
      pg,
      "select",
    ],
    [
      "from projects",
      "Read the project rows and sort by most recent update.",
      { database: "flow_example", node: "PostgreSQL" },
      "result",
    ],
    [
      "rows: res.rows",
      "Collect rows and row count for the plugin reply.",
      pg,
      "result",
    ],
    [
      "dispatch(message)",
      "Copy the request context to the projects.listed message.",
      pg,
      "reply",
    ],
    [
      "app(message, state)",
      "Process the reply in a new dispatch.",
      server,
      "reply",
    ],
    [
      "handler(msg",
      "Resume the original request using its request ID.",
      server,
      "reply",
    ],
    ["http.json", "Wrap the project rows in a response body.", server, "body"],
    [
      'type: "respond"',
      "Build the JSON response effect.",
      { ...server, status: response.status },
      "response",
    ],
    [
      "plugin.handle",
      "Pass the response effect to the HTTP plugin.",
      server,
      "response",
    ],
    [
      "res.end",
      "Write JSON to the matching connection and finish the response.",
      server,
      "json",
    ],
    [
      "dispatch(",
      "Decode the JSON and dispatch the success message.",
      { ...client, clientId: request.id, onSuccess: request.onSuccess },
      "loaded",
    ],
    [
      "app(message, state)",
      "Run the client handler with the decoded projects.",
      client,
      "loaded",
    ],
    [
      "own.call",
      "Select the loaded handler on the Projects component.",
      client,
      "loaded",
    ],
    [
      "store.set",
      "Choose the store path and the message to send after writing.",
      client,
      "projects",
    ],
    [
      'type: "set"',
      "Create a store effect with paint as its success message.",
      store,
      "change",
    ],
    [
      "plugin.handle",
      "Forward the write to the store plugin.",
      store,
      "change",
    ],
    [
      "applyChange",
      "Apply the change to the current state.",
      { ...store, state: prev },
      "change",
    ],
    [
      "return setAt",
      "Replace the projects array while preserving the previous state.",
      { path: change.path, prev },
      "state",
    ],
    [
      "dispatch(",
      "Commit the new state and queue paint with both snapshots.",
      store,
      "paint",
    ],
    [
      "queue[head]",
      "Take paint from the queue after the store effect completes.",
      view,
      "paint",
    ],
    [
      "own.call",
      "Deliver the two state snapshots to the paint handler.",
      view,
      "paint",
    ],
    [
      "this.view.diff",
      "Compare the old and new lists using the compiled view.",
      view,
      "states",
    ],
    [
      "patches.push",
      "Group all new projects into one insertion patch.",
      { ...view, key: "project.id" },
      "patches",
    ],
    [
      'type: "update"',
      "Wrap the patches in a DOM update effect.",
      view,
      "update",
    ],
    [
      "plugin.handle",
      "Send the effect to the mounted DOM plugin.",
      view,
      "update",
    ],
    [
      "parent.insertBefore",
      "Insert the new list items in the browser.",
      { ...view, target: "ul" },
      "ui",
    ],
  ];
  return { payloads, calls };
}
