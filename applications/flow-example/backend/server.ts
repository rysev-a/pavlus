import { readFileSync } from "node:fs";
import type { Effect, Message } from "@pavlus/client";
import {
  createHttpServerPlugin,
  createPostgresPlugin,
  createServerApp,
} from "@pavlus/server";
import pg from "pg";
import { app } from "./app.ts";
import { routes } from "./routes.ts";

export async function startApi(
  url: string,
  port: number,
  onStep?: (message: Message, effects: Effect[]) => void,
) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query(
      readFileSync(new URL("./schema.sql", import.meta.url), "utf8"),
    );
  } finally {
    await db.end();
  }
  const http = createHttpServerPlugin({ host: "127.0.0.1", port });
  const server = createServerApp({
    app,
    routes,
    onStep,
    plugins: { pg: createPostgresPlugin({ url }), http },
  });
  await http.listening();
  return server;
}
