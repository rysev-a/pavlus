import { writeFileSync } from "node:fs";
import { runWorker } from "./store-worker.mjs";
const report = await runWorker("store-ops.js", [1000, 10000, 50000]);
writeFileSync("store-ops.json", JSON.stringify(report, null, 2) + "\n");
