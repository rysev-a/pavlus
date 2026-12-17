import { readFile } from "node:fs/promises";
import {
  createPostgresPlugin,
  type PgQueryReply,
  pgEffector as pg,
  type SqlQuery,
} from "@pavlus/server";

// The live plugin needs a few reads for a single render. Keep their replies
// local to that render, including background updates without a request ID.
export type Query = (q: SqlQuery) => Promise<PgQueryReply>;
export async function connect(url: string) {
  const db = createPostgresPlugin({
    url,
    defaultTimeoutMs: 8000,
    config: { max: 12 },
  });
  try {
    await db.pool.query(
      await readFile(new URL("schema.sql", import.meta.url), "utf8"),
    );
  } catch (error) {
    await db.close();
    throw error;
  }
  const query: Query = (q) =>
    new Promise((resolve, reject) => {
      db.handle(pg.query(q, { replyTo: "rows", onError: "error" }), {
        getState: () => undefined,
        dispatchEffect: () => {
          throw new Error("Unexpected nested database effect");
        },
        dispatch(m) {
          if (m.id === "rows") resolve(m.payload as PgQueryReply);
          else reject(m.payload);
        },
      });
    });
  return { query, close: () => db.close() };
}
