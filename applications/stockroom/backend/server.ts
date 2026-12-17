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
export async function startApi(url: string) {
  await initialize(url);
  const http = createHttpServerPlugin({
    host: "127.0.0.1",
    port: 0,
    limits: { bodyBytes: 8192 },
  });
  const sql = createPostgresPlugin({ url, config: { max: poolSize } });
  const server = createServerApp({ app, routes, plugins: [sql, http] });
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
