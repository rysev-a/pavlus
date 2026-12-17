import { readFile, writeFile } from "node:fs/promises";
import type { Report } from "./run.ts";

const data: Report = JSON.parse(
  await readFile(new URL("results.json", import.meta.url), "utf8"),
);
const fmt = (n: number) => n.toLocaleString("en-US");
const esc = (v: string) =>
  v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const names: Record<string, string> = {
  node: "Node HTTP",
  ping: "Pavlus JSON",
  point: "Product lookup",
  mixed: "Mixed workload",
};
const colors = ["#909ea8", "#4163c9", "#b87413", "#05745c"];
const keys = Object.keys(names);
const levels = [...new Set(data.server.map((r) => r.connections))];
const orders = data.server.filter((r) => r.workload === "mixed");
// Choose one complete trial per level. Do not mix percentiles across runs.
const mixed = levels.map((level) =>
  orders.filter((r) => r.connections === level).sort((a, b) => a.rps - b.rps),
);
const selected = mixed.map((group) => group[Math.floor(group.length / 2)]);
const plotted = [
  ...data.server.filter((r) => r.workload !== "mixed"),
  ...selected,
];
const best = selected.reduce((a, b) => (a.rps >= b.rps ? a : b));
const writes = orders.reduce((sum, r) => sum + r.committed, 0);
const total = data.server.reduce((sum, r) => sum + r.requests, 0);
const errors = data.server.reduce((sum, r) => sum + r.errors, 0);
const browser = data.results.at(-1)!;
function chart(metric: "rps" | "p95" | "p99") {
  const max = Math.max(...data.server.map((row) => row[metric]));
  const unit = metric === "rps" ? 10000 : 1;
  const step = Math.ceil(max / (unit * 4)) * unit;
  const x = (i: number) => 90 + (710 * i) / (levels.length - 1);
  const y = (n: number) => 254 - (230 * n) / (step * 4);
  const grid = Array.from(
    { length: 5 },
    (_, i) =>
      `<line x1="75" x2="822" y1="${y(i * step)}" y2="${y(i * step)}" stroke="#e0e8e7"/><text x="60" y="${y(i * step) + 4}" text-anchor="end">${fmt(i * step)}</text>`,
  ).join("");
  const axis = levels
    .map((n, i) => `<text x="${x(i)}" y="279" text-anchor="middle">${n}</text>`)
    .join("");
  const series = keys
    .map((key, i) => {
      const rows = plotted.filter((row) => row.workload === key);
      const points = rows.map((r, j) => `${x(j)},${y(r[metric])}`).join(" ");
      return (
        `<polyline fill="none" stroke="${colors[i]}" stroke-width="3" points="${points}"/>` +
        rows
          .map(
            (r, j) =>
              `<circle cx="${x(j)}" cy="${y(r[metric])}" r="5" fill="${colors[i]}" stroke="white" stroke-width="1.5"><title>${names[key]} · ${fmt(r[metric])} ${metric === "rps" ? "req/s" : "ms"}</title></circle>`,
          )
          .join("")
      );
    })
    .join("");
  return `<svg id="${metric}" role="img" aria-label="${metric} by connection count" viewBox="0 0 850 290" ${metric === "rps" ? "" : 'style="display:none"'}>${grid}${axis}${series}</svg>`;
}
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stockroom · Pavlus performance</title>
<link rel="icon" href="./mark.svg" type="image/svg+xml">
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:40px 20px;max-width:1050px;background:#f5f7f7;color:#162d2b;font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
header,.top,.legend,.controls{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{color:#05745c;font-weight:650}h1{font-size:clamp(28px,5vw,39px);line-height:1.13;letter-spacing:-.04em;margin:26px 0 10px}
h2{font-size:20px;letter-spacing:-.03em;margin:0}p,small,th,svg text{color:#586c70;fill:#586c70}p{margin:8px 0 0}small{font-size:13px;font-weight:500}
section,.stats div{padding:24px;border:1px solid #dfe6e4;border-radius:15px;background:#fff;margin-top:18px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.stats div{margin-top:24px}.stats strong{display:block;font-size:30px;letter-spacing:-.04em}
.stats span{font-size:13px;color:#05745c;font-weight:600}.controls{gap:4px;padding:4px;background:#eff4f4;border-radius:9px}
button{color:#345350;font:600 13px system-ui;border:0;padding:7px 10px;border-radius:6px;cursor:pointer;background:transparent}
button[aria-pressed=true]{background:#05745c;color:white}
svg{display:block;width:100%;margin:12px 0 0;font-size:13px}
.legend{justify-content:center;gap:22px;font-size:13px;margin:12px 0 20px}.legend i{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:50%}
.axis{text-align:center;font-size:13px;margin:0}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px;text-align:right;white-space:nowrap;margin-top:14px}
th,td{padding:9px 10px;border-bottom:1px solid #e6eceb}th{font-size:12px;background:#f2f6f6}td:first-child,th:first-child{text-align:left}
tr:last-child td{border-bottom:0}tr.focus{background:#e8f7f2}footer{margin-top:18px}
@media(max-width:700px){body{padding:20px 10px}.stats{grid-template-columns:1fr;gap:8px;margin-top:12px}.stats div{margin:0;padding:12px 16px}.stats strong{font-size:22px;display:inline;margin-right:8px}.stats small{display:block}section{padding:16px}.legend{gap:9px}.scroll svg{min-width:540px}}
</style></head>
<body>
<header>Stockroom / Pavlus <small>Local benchmark · ${esc(data.date.slice(0, 10))} UTC</small></header>
<h1>Inventory under load</h1>
<p>${fmt(data.products)} products in PostgreSQL · ${fmt(total)} measured requests across four workloads · ${errors} errors</p>
<div class="stats">
<div><small>Best median mixed rate</small><strong>${fmt(best.rps)} req/s</strong><span>${best.connections} active connections</span></div>
<div><small>p95 at that connection level</small><strong>${best.p95} ms</strong><span>95th percentile</span></div>
<div><small>Move + edit in ${fmt(browser.size)} rows</small><strong>${browser.sync.p50} ms</strong><span>Median through DOM update</span></div>
</div>
<section>
<div class="top"><h2>Server performance</h2><div class="controls">
<button aria-pressed="true" data-key="rps">Requests/s</button><button aria-pressed="false" data-key="p95">p95 ms</button><button aria-pressed="false" data-key="p99">p99 ms</button></div></div>
<div class="scroll">${chart("rps")}${chart("p95")}${chart("p99")}</div>
<p class="axis">Concurrent connections · evenly spaced test levels</p>
<div class="legend">${keys.map((key, i) => `<span><i style="background:${colors[i]}"></i>${names[key]}</span>`).join("")}</div>
<p>Node HTTP and Pavlus JSON return the same small JSON body. Product lookup reads one indexed row. The mixed workload runs 80% lookups, 15% paginated list queries and 5% stock receipts with a ledger entry.</p>
<h2 style="margin-top:24px">Mixed workload variability</h2>
<p>Three trials per level. The chart and detailed table use the trial with the median request rate at each level. The ranges below include all trials.</p>
<div class="scroll"><table><thead><tr><th>Connections</th><th>Throughput range</th><th>Median rate</th><th>p95 range</th></tr></thead><tbody>
${mixed
  .map((group) => {
    const p = group.map((r) => r.p95);
    return `<tr><td>${group[0].connections}</td><td>${fmt(group[0].rps)}–${fmt(group.at(-1)!.rps)} req/s</td><td>${fmt(group[Math.floor(group.length / 2)].rps)} req/s</td><td>${Math.min(...p)}–${Math.max(...p)} ms</td></tr>`;
  })
  .join("")}
</tbody></table></div>
<h2 style="margin-top:24px">All workloads</h2>
<div class="scroll"><table><thead><tr><th>Workload</th><th>Connections</th><th>Requests/s</th><th>p50 ms</th><th>p95 ms</th><th>p99 ms</th><th>Errors</th></tr></thead><tbody>
${plotted.map((r) => `<tr class="${r === best ? "focus" : ""}"><td>${names[r.workload]}</td><td>${r.connections}</td><td>${fmt(r.rps)}</td><td>${r.p50}</td><td>${r.p95}</td><td>${r.p99}</td><td>${r.errors}</td></tr>`).join("\n")}
</tbody></table></div></section>
<section>
<h2>Keyed rows in Chromium</h2>
<p>Each update copies the array, edits the second row and optionally moves the last row to the front. The test checks node identity and the exact patches. Each operation has ${browser.samples} timed samples.</p>
<div class="scroll"><table><thead><tr><th>Rows</th><th>Operation</th><th>Page load</th><th>DOM p50</th><th>DOM p95</th><th>With layout p50</th><th>With layout p95</th></tr></thead><tbody>
${data.results.map((r) => `<tr><td>${fmt(r.size)}</td><td>${r.operation}</td><td>${r.loadMs} ms</td><td>${r.sync.p50} ms</td><td>${r.sync.p95} ms</td><td>${r.layout.p50} ms</td><td>${r.layout.p95} ms</td></tr>`).join("\n")}
</tbody></table></div>
<p>Page load is one size change, including the API call and first layout. DOM times include the store, message dispatch, generated diff and DOM operations. The layout column also forces a geometry read. Browser paint is excluded.</p>
</section>
<section>
<h2>Inventory checks</h2>
<p>${fmt(writes)} receipts including warm-up matched both the ledger count and total stock increase. In a separate race for five units, ${data.race.accepted} orders succeeded and ${data.race.rejected} returned HTTP 409. Final stock was zero.</p>
<h2 style="margin-top:22px">Test conditions</h2>
<p>${esc(data.cpu)} · ${esc(data.platform)} · Node ${data.node} · PostgreSQL ${esc(data.postgres.split(" ")[0])} in Docker · pool of ${data.poolSize} · Chromium ${data.chromium}</p>
<p>Each local trial used a separate closed-loop client, HTTP keep-alive, one second of warm-up and five seconds of measurement. The mixed workload ran three times per level, reversing the middle sweep. Other workloads ran once per level. Latency includes response parsing. These figures describe this machine, payload and cache state. Production capacity requires testing with real traffic and longer runs.</p>
</section>
<footer><small>Reproduce from the repository root with <code>npm run bench -w stockroom</code>.</small></footer>
<script>
for(const button of document.querySelectorAll("button")) button.onclick=()=>{
  for(const other of document.querySelectorAll("button"))other.setAttribute("aria-pressed",String(other===button));
  for(const svg of document.querySelectorAll("svg"))svg.style.display=svg.id===button.dataset.key?"block":"none";
};
</script>
</body></html>`;
await writeFile(new URL("../public/performance.html", import.meta.url), html);
