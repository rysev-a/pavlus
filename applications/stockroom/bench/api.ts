import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type pg from "pg";

type Result = {
  workload: string;
  connections: number;
  seconds: number;
  requests: number;
  errors: number;
  firstError?: string;
  rps: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  committed: number;
};

export async function measureApi(
  port: number,
  control: number,
  db: pg.Client,
  quick: boolean,
) {
  const results = [];
  const base = (
    await db.query("select sum(stock)::int as units from stockroom_products")
  ).rows[0].units;
  let committed = 0;
  for (const workload of ["node", "ping", "point", "mixed"]) {
    // Reverse the middle sweep so the highest concurrency is not always last.
    const trials = workload === "mixed" && !quick ? 3 : 1;
    for (let trial = 1; trial <= trials; trial++) {
      const levels = quick ? [8] : [1, 16, 64, 128];
      for (const connections of trial === 2 ? levels.reverse() : levels) {
        const delays = monitorEventLoopDelay({ resolution: 10 });
        delays.enable();
        const worker = new URL("./worker.ts", import.meta.url);
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [
            fileURLToPath(worker),
            String(workload === "node" ? control : port),
            workload,
            String(connections),
            quick ? "1" : "5",
          ],
          { timeout: 30000 },
        );
        delays.disable();
        const data: Result = JSON.parse(stdout);
        const row = {
          ...data,
          trial,
          loopP99: Number((delays.percentile(99) / 1e6).toFixed(2)),
          rssMiB: Math.round(process.memoryUsage.rss() / 1048576),
        };
        console.log(
          `${workload} ×${connections}: ${row.rps} req/s, p95 ${row.p95} ms, p99 ${row.p99} ms, ${row.errors} errors`,
        );
        results.push(row);
        assert.equal(row.errors, 0, row.firstError);
        assert(row.requests > 0);
        committed += row.committed;
        if (workload === "mixed") {
          const {
            rows: [check],
          } =
            await db.query(`select (select count(*)::int from stockroom_movements) entries,
            (select sum(stock)::int from stockroom_products) units`);
          assert.equal(
            check.entries,
            committed,
            "movement count including warm-up",
          );
          assert.equal(
            check.units,
            base + committed,
            "stock including warm-up",
          );
        }
      }
    }
  }
  return results;
}
