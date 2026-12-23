import { chromium } from "playwright";
import { bundle } from "./adapters.mjs";
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
process.chdir(import.meta.dirname);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("http://localhost/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><body>",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
    }),
  );
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: await bundle("mutable-browser.js") });
  await page.evaluate(() => window.list.verify());
  console.log("Store, DOM, identity and undo checks passed");
  const results = [];
  for (const size of [100, 1000, 10000])
    for (const history of [0, 1000])
      for (const storeOnly of [false, true]) {
        const runs = [];
        for (let trial = 0; trial < 3; trial++) {
          runs.push(
            await page.evaluate(
              (args) => window.list.measure(...args),
              [size, history, storeOnly, trial],
            ),
          );
        }
        for (const [i, row] of runs[0].entries()) {
          const modes = storeOnly
            ? ["diff", "mutable"]
            : ["diff", "update", "mutable"];
          const medians = {};
          for (const mode of modes) {
            const samples = runs
              .flatMap((run) => run[i][mode])
              .sort((a, b) => a - b);
            medians[mode] = {
              median: samples[22],
              p25: samples[11],
              p75: samples[33],
            };
          }
          results.push({
            size,
            history,
            storeOnly,
            workload: row.name,
            ...medians,
          });
          console.log(
            size,
            history,
            storeOnly ? "store" : "DOM",
            row.name,
            ...modes.map((m) => medians[m].median.toFixed(3)),
          );
        }
      }
  writeFileSync(
    "mutable.json",
    JSON.stringify(
      {
        cpu: cpus()[0].model,
        chromium: browser.version(),
        unit: "us per commit",
        results,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
