// Isolate the load generator from the API's event loop. Only the local
// ephemeral port created by this benchmark is used.
import { Agent, request } from "node:http";
import { performance } from "node:perf_hooks";

const [rawPort, workload, rawConnections, rawSeconds] = process.argv.slice(2);
const port = Number(rawPort),
  connections = Number(rawConnections),
  seconds = Number(rawSeconds);
const agent = new Agent({ keepAlive: true, maxSockets: connections });
const body = JSON.stringify({ delta: 1, note: "Benchmark receipt" });
let seq = 0,
  committed = 0;
function send(): Promise<void> {
  const n = seq++;
  const id = ((n * 7919 + Math.floor(n / 20)) % 100000) + 1;
  const mixed = workload === "mixed";
  const ping = workload === "ping" || workload === "node";
  const write = mixed && n % 20 === 0;
  const page = mixed && n % 20 >= 17;
  const path = ping
    ? "/api/ping"
    : page
      ? "/api/products?limit=25&offset=" + (Math.floor(n / 20) % 100) * 25
      : "/api/products/" + id + (write ? "/adjust" : "");
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path,
        agent,
        method: write ? "POST" : "GET",
        headers: write
          ? {
              "content-type": "application/json",
              "content-length": Buffer.byteLength(body),
            }
          : {},
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("error", reject);
        res.on("end", () => {
          try {
            if (res.statusCode !== 200)
              throw Error(`HTTP ${res.statusCode}: ${raw.slice(0, 120)}`);
            const data = JSON.parse(raw);
            const valid = ping
              ? data.ok === true
              : page
                ? data.rows?.length === 26 &&
                  data.rows[0].id === 100000 - (Math.floor(n / 20) % 100) * 25
                : data.id === id &&
                  Number.isInteger(data.stock) &&
                  (!write || Number.isInteger(data.receipt));
            if (!valid) throw Error("Unexpected response for " + path);
            if (write) committed++;
            resolve();
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(8000, () => req.destroy(new Error("Request timeout")));
    req.end(write ? body : undefined);
  });
}

async function phase(ms: number) {
  const times: number[] = [];
  let errors = 0,
    firstError: string | undefined;
  const start = performance.now();
  await Promise.all(
    Array.from({ length: connections }, async () => {
      while (performance.now() - start < ms) {
        const t = performance.now();
        try {
          await send();
          times.push(performance.now() - t);
        } catch (e) {
          errors++;
          firstError ??= String(e);
        }
      }
    }),
  );
  const elapsed = (performance.now() - start) / 1000;
  times.sort((a, b) => a - b);
  const p = (n: number) =>
    Number((times[Math.ceil(times.length * n) - 1] ?? 0).toFixed(3));
  return {
    workload,
    connections,
    seconds: Number(elapsed.toFixed(3)),
    requests: times.length,
    errors,
    firstError,
    rps: Math.round(times.length / elapsed),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
  };
}
try {
  const warm = await phase(1000);
  if (warm.errors) throw Error("Warm-up: " + warm.firstError);
  const result = await phase(seconds * 1000);
  console.log(JSON.stringify({ ...result, committed }));
} finally {
  agent.destroy();
}
