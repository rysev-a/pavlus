import { readFile } from "node:fs/promises";
import {
  createHttpServerPlugin,
  createPostgresPlugin,
  createServerApp,
} from "@pavlus/server";
import pg from "pg";
import { app, routes } from "./app.ts";

export async function initialize(url: string) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query(
      await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
    );
    await db.query("analyze stockroom_products");
  } finally {
    await db.end();
  }
}

export const poolSize = 12;
export async function startApi(url: string, debug = false) {
  await initialize(url);
  const http = createHttpServerPlugin({
    host: "127.0.0.1",
    port: 0,
    limits: { bodyBytes: 8192 },
  });
  const sql = createPostgresPlugin({ url, config: { max: poolSize } });
  const trace = debug
    ? (
        await import("../../../framework/debug-panel/fullstack/http.ts")
      ).createHttpTrace(["stockroom_products", "stockroom_movements"])
    : undefined;
  trace?.attach(http);
  const server = createServerApp({
    app: trace?.handler(app) ?? app,
    routes,
    plugins: { pg: sql, http },
    onPlugins: trace?.onPlugins,
    onStep: trace?.onStep,
  });
  try {
    const { port } = await http.listening();
    return {
      port,
      origin: "http://127.0.0.1:" + port,
      close: () => server.shutdown({ timeoutMs: 5000 }),
    };
  } catch (e) {
    await server.shutdown({ timeoutMs: 1000 });
    throw e;
  }
}
