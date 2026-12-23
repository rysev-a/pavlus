import { chromium } from "playwright";
import { build } from "esbuild";

import { cpus } from "node:os";
export async function runWorker(entry, sizes) {
  process.chdir(import.meta.dirname);
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: "browser",
    minify: true,
  });
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  try {
    const page = await browser.newPage();
    await page.route("http://localhost/**", (route) => {
      const js = route.request().url().endsWith("worker.js");
      return route.fulfill({
        contentType: js ? "application/javascript" : "text/html",
        body: js ? outputFiles[0].text : "<!doctype html>",
        headers: {
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Embedder-Policy": "require-corp",
        },
      });
    });
    await page.goto("http://localhost/");
    const report = {
      cpu: cpus()[0].model,
      chromium: browser.version(),
      unit: "us per write [p25, median, p75]",
      runs: [],
    };
    for (const size of sizes)
      for (const history of [0, 1000]) {
        const rows = await page.evaluate(
          (args) =>
            new Promise((resolve, reject) => {
              const w = new Worker("/worker.js");
              w.onmessage = (e) => {
                w.terminate();
                resolve(e.data);
              };
              w.onerror = (e) => reject(Error(e.message));
              w.postMessage(args);
            }),
          [size, history],
        );
        console.log("Verified", size, history, rows.length);
        report.runs.push({ size, history, rows });
      }
    return report;
  } finally {
    await browser.close();
  }
}
