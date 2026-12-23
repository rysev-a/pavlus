import { writeFileSync } from "node:fs";
import { runWorker } from "./store-worker.mjs";
const report = await runWorker("store-mixed.js", [1000, 10000, 50000]);
writeFileSync("store-mixed.json", JSON.stringify(report, null, 2) + "\n");
for (const { size, history, rows } of report.runs)
  for (const { name, times } of rows)
    console.log(size, history, name, ...Object.values(times).map((t) => t[1]));
