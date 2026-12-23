import { readFileSync, writeFileSync } from "node:fs";
const report = JSON.parse(
  readFileSync(new URL("./store-ops.json", import.meta.url)),
);
const lines = [
  "# Store writes by position",
  "",
  `Measured in a dedicated Chromium ${report.chromium} worker on ${report.cpu}. Values are median microseconds per write. Lower is faster. Bold marks the smallest rounded median in each row. See [raw quartiles](store-ops.json) before interpreting small differences.`,
  "",
  "Run `node store-ops.mjs && node store-ops-report.mjs` from docs/benchmarks with repository and benchmark dependencies and Playwright Chromium installed.",
  "",
  "## Implementations",
  "",
  "- Current uses the repository's createStorePlugin. All other columns share a specialized list Store with identical validation, inserted row cloning and inverse operations.",
  "- Splice uses one splice for insertion or removal and two for a move. Every move records one undo entry.",
  "- Range uses copyWithin over the affected interval. Insert grows the array with push first. Remove finishes with pop.",
  "- Copy uses toSpliced for insert and remove, or slice followed by copyWithin for move.",
  "- Hybrid chooses Copy if at least max(40, length / 5) rows shift, otherwise Range.",
  "- Burst copies on the first qualifying write and every 32nd qualifying write thereafter. Other writes use Range.",
  "- Ends uses unshift, shift, push or pop where applicable. Full moves use push(shift()) or unshift(pop()).",
  "",
  "## Method",
  "",
  "Only Store.handle runs inside the timed loop. No templates, DOM, dispatch, or change hints. Each batch contains one operation at one relative position or one fixed pair of zero-based indices. Inserts grow the array and removals shrink it. Positions are recalculated at each write. No reverse operations run inside timing. Move destinations are final indices.",
  "",
  "Each sample averages 16 × 32 writes at 1,000 rows, 4 × 64 at 10,000 or 2 × 32 at 50,000. Each Store starts with an equally sized array of row objects. Two forced collections occur before timing each case. Order rotates across 3 warmups and 12 measured samples. Each Store starts with empty history. The 1,000-entry cap is never reached. The current Store can retain earlier arrays for undo while experimental stores retain inverse operations.",
  "",
  "The harness verifies final order and history length after every batch and checks experimental undo separately. Results depend on array age, spare capacity, garbage collection and browser. Batch averages do not predict the latency of a single write. At 50,000 rows, timer resolution can round very short operations to zero.",
];
for (const { size, history, rows } of report.runs) {
  lines.push(
    "",
    `## ${size.toLocaleString("en-US")} starting rows, history ${history ? "on" : "off"}`,
    "",
  );
  for (const type of ["insert", "remove", "move"]) {
    lines.push(
      `### ${type}`,
      "",
      "| Position | Current | Splice | Range | Copy | Hybrid | Burst | Ends |",
      "|---|---:|---:|---:|---:|---:|---:|---:|",
    );
    for (const r of rows.filter((r) => r.type === type)) {
      const medians = Object.values(r.times).map((v) => v[1]);
      const best = Math.min(...medians);
      const values = [
        "current",
        "splice",
        "shiftRange",
        "copy",
        "hybrid",
        "burst",
        "ends",
      ].map((k) => {
        const m = r.times[k]?.[1];
        if (m === undefined) return "—";
        return m === best ? "**" + m.toFixed(3) + "**" : m.toFixed(3);
      });
      lines.push(
        "| " +
          (type === "move" ? r.from + " → " + r.to : r.position * 100 + "%") +
          " | " +
          values.join(" | ") +
          " |",
      );
    }
    lines.push("");
  }
}
writeFileSync(new URL("./store-ops.md", import.meta.url), lines.join("\n"));
