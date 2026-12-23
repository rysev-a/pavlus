import { readFileSync } from "node:fs";
import type { Message } from "@pavlus/core";
import { toHtml } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import {
  createServerApp,
  createHttpServerPlugin,
  createWsServerPlugin,
  createPostgresPlugin,
  httpEffector as http,
} from "@pavlus/server";
import { users } from "./users.ts";

const read = (file: string) => readFileSync(file, "utf8");
const form = compileToView(read("frontend/form.pavlus"));
const list = compileToView(read("frontend/users.pavlus"));
const render = (users: object[], request: string) =>
  toHtml(list.render({ users, request }), { live: true });
const html = read("frontend/index.html").replace(
  "<!--form-->",
  toHtml(form.render({}), { live: true }),
);
const browser = read("frontend/client.js");
const live = read("../runtime/live.js");

function app(message: Message) {
  if (message.id !== "http.request") return users(message, render);
  const { path } = message.payload as { path: string };
  if (path === "/") return [http.respond({ html })];
  if (path === "/health") return [http.text("ready")];
  if (path === "/client.js" || path === "/live.js") {
    return [
      http.respond({
        body: path === "/client.js" ? browser : live,
        headers: { "content-type": "text/javascript" },
      }),
    ];
  }
  return [http.text("Not found", 404)];
}

const db = createPostgresPlugin({ url: process.env.DATABASE_URL });
await db.pool.query(read("backend/schema.sql"));
const server = createHttpServerPlugin({ host: "0.0.0.0", port: 5208 });
const socket = createWsServerPlugin({
  http: server,
  path: "/live",
  origins: ["http://127.0.0.1:5208"],
});

createServerApp({
  plugins: { http: server, ws: socket, pg: db },
  app,
  onStep(message, effects) {
    for (const effect of effects) {
      if (effect.plugin === "http") continue;
      const action = effect.plugin === "pg" ? effect.sql : effect.type;
      console.log(message.ctx?.rid, message.id, "→", effect.plugin, action);
    }
  },
});
await server.listening();
console.log("Orbit listening on http://127.0.0.1:5208");
