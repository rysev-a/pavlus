import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";

const docker = (...args: string[]) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();

// Always create an isolated database. Ignore all external DATABASE_URL values.
export async function temporaryDatabase<T>(
  run: (url: string, client: pg.Client) => Promise<T>,
) {
  const password = randomBytes(16).toString("hex");
  const container = docker(
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=" + password,
    "postgres:17-alpine",
  );
  function close() {
    docker("stop", "--time", "3", container);
  }
  function interrupt() {
    try {
      close();
    } finally {
      process.exit(130);
    }
  }
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    const port = docker("port", container, "5432/tcp").split(":").at(-1);
    const url = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
    for (let i = 0; i < 80; i++) {
      const db = new pg.Client({
        connectionString: url,
        connectionTimeoutMillis: 1000,
      });
      db.on("error", () => {});
      try {
        await db.connect();
      } catch {
        await db.end().catch(() => {});
        await delay(250);
        continue;
      }
      try {
        return await run(url, db);
      } finally {
        await db.end();
      }
    }
    throw Error("PostgreSQL did not start");
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    close();
  }
}
