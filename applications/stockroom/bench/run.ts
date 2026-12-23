import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { poolSize, startApi } from "../backend/server.ts";
import { measureApi } from "./api.ts";
import { measureBrowser } from "./browser.ts";
import { temporaryDatabase } from "./database.ts";

const quick = process.argv.includes("--quick");

async function contention(origin: string) {
  const post = (path: string, data: object) =>
    fetch(origin + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  const created = await post("/api/products", {
    name: "Last units",
    location: "A-01",
    category: "Audio",
    cents: 1000,
    stock: 5,
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const statuses = await Promise.all(
    Array.from({ length: 32 }, async () => {
      const res = await post(`/api/products/${id}/adjust`, {
        delta: -1,
        note: "Order",
      });
      await res.json();
      return res.status;
    }),
  );
  const counts = {
    accepted: statuses.filter((s) => s === 200).length,
    rejected: statuses.filter((s) => s === 409).length,
  };
  assert.deepEqual(counts, { accepted: 5, rejected: 27 });
  const product = await (await fetch(`${origin}/api/products/${id}`)).json();
  assert.equal(product.stock, 0);
  const history = await (
    await fetch(`${origin}/api/movements?product=${id}`)
  ).json();
  assert.equal(history.rows.length, 6); // opening balance and five successful shipments
  return counts;
}

async function run() {
  return temporaryDatabase(async (url, db) => {
    const api = await startApi(url);
    const control = createServer((req, res) => {
      if (req.method !== "GET" || req.url !== "/api/ping") {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: true }));
    });
    try {
      control.listen(0, "127.0.0.1");
      await once(control, "listening");
      const pg = (await db.query("show server_version")).rows[0].server_version;
      const { products } = await (
        await fetch(api.origin + "/api/summary")
      ).json();
      assert.equal(products, 100000);
      const server = await measureApi(
        api.port,
        (control.address() as AddressInfo).port,
        db,
        quick,
      );
      const browser = await measureBrowser(api.origin, quick);
      const race = await contention(api.origin);
      return {
        date: new Date().toISOString(),
        node: process.version,
        cpu: os.cpus()[0].model,
        platform: process.platform,
        poolSize,
        postgres: pg,
        products,
        race,
        server,
        ...browser,
      };
    } finally {
      control.close();
      await api.close();
    }
  });
}
export type Report = Awaited<ReturnType<typeof run>>;
const results = await run();
console.log("Last five units:", results.race);
if (!quick) {
  await writeFile(
    new URL("./results.json", import.meta.url),
    JSON.stringify(results, null, 2) + "\n",
  );
  await import("./report.ts");
  console.log("Saved bench/results.json and public/performance.html");
}
