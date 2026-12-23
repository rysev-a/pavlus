import { chromium } from "playwright";
import { bundle } from "./adapters.mjs";
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
process.chdir(import.meta.dirname);
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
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
  await page.addScriptTag({ content: await bundle("move-browser.js") });
  const results = {
    cpu: cpus()[0].model,
    chromium: browser.version(),
    unit: "us per move [p25, median, p75]",
    sweep: {},
    withHistory: {},
    validation: [],
  };
  for (const history of [0, 1000])
    for (const size of [100, 1000, 10000, 50000]) {
      const rows = await page.evaluate(
        (n) => window.list.sweep(n),
        [size, history],
      );
      results[history ? "withHistory" : "sweep"][size] = rows;
      console.log(
        size,
        rows
          .map((r) =>
            [r.distance, r.inPlace[1], r.copy[1], r.burst[1]].join("/"),
          )
          .join(" "),
      );
    }
  await page.evaluate(() => window.list.verify());
  console.log("Hybrid identity, threshold and undo checks passed");
  for (const size of [100, 1000, 10000])
    for (const storeOnly of [true, false])
      for (const workload of ["local", "mixed", "uniform"]) {
        const row = await page.evaluate(
          (args) => window.list.validate(args),
          [size, storeOnly, workload],
        );
        results.validation.push(row);
        console.log(
          size,
          storeOnly ? "store" : "DOM",
          workload,
          ...["current", "inPlace", "copy", "hybrid", "burst"].map(
            (k) => row[k][1],
          ),
        );
      }
  writeFileSync("move.json", JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser.close();
}
