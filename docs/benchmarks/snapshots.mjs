import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { chromium } from "playwright";
import { bundle, entries, packages } from "./adapters.mjs";
import { scenarios } from "../site/frontend/snapshot-data.ts";

const cwd = "../site/static-rust";
execFileSync(
  "cargo",
  [
    "build",
    "--locked",
    "--lib",
    "--profile",
    "snapshot",
    "--target",
    "wasm32-unknown-unknown",
    "--features",
    "snapshot",
    "--target-dir",
    "target",
  ],
  { cwd },
);
const wasm = readFileSync(
  cwd + "/target/wasm32-unknown-unknown/snapshot/cache_guide.wasm",
);
const worker = await bundle("../site/frontend/snapshot-worker.ts");
const models = await bundle("../site/frontend/snapshot-data.ts");
const pavlus = await bundle("snapshot-pavlus.js");
const browser = await chromium.launch();
const results = {
  cpu: cpus()[0].model,
  browser: "Chromium " + browser.version(),
  warmups: 2,
  runs: 6,
  rows: [],
};
async function measure({ size, mode, scenarios, warmups, runs }) {
  const root = document.querySelector("main");
  const replace = await window.list.mount(root, mode);
  await replace(window.models.snapshot(size, "same", false).rows);
  const original = Array.from(root.querySelectorAll("ul > li"));
  if (original.length !== size) throw Error("Initial row count");
  const times = {};
  for (const scenario of scenarios) {
    const samples = [];
    for (let i = 0; i < warmups + runs; i++) {
      const rows = window.models.snapshot(size, scenario, i % 2 === 0).rows;
      const start = performance.now();
      await replace(rows);
      if (i >= warmups) samples.push(performance.now() - start);
      const nodes = root.querySelectorAll("ul > li");
      if (nodes.length !== size) throw Error("Row count");
      for (let j = 0; j < size; j++) {
        const id =
          scenario === "both" && i % 2 === 0
            ? ((j + size - 1) % size) + 1
            : j + 1;
        const expected =
          id === 2 && scenario !== "same" && i % 2 === 0
            ? "Edited"
            : "Row " + id;
        if (nodes[j] !== original[id - 1] || nodes[j].textContent !== expected)
          throw Error(scenario + " invalid row " + j);
      }
    }
    if (scenario === "both") {
      const direction = (parity) =>
        +samples
          .filter((_, i) => i % 2 === parity)
          .sort((a, b) => a - b)[1]
          .toFixed(4);
      times.toFront = direction(0);
      times.toEnd = direction(1);
    }
    samples.sort((a, b) => a - b);
    times[scenario] = +(
      (samples[runs / 2 - 1] + samples[runs / 2]) /
      2
    ).toFixed(4);
  }
  return times;
}
try {
  const adapters = await Promise.all(
    entries
      .filter(([, pkg]) => pkg)
      .map(async ([name, pkg, file]) => ({
        name,
        version: packages[pkg],
        script: await bundle(file),
        mode: "snapshot",
      })),
  );
  for (const mode of ["ts", "tsWorker", "wasm", "wasmWorker"])
    adapters.push({
      name:
        "Pavlus " +
        (mode.startsWith("ts") ? "TS" : "Wasm") +
        (mode.endsWith("Worker") ? " · Worker" : ""),
      version: JSON.parse(readFileSync("../../framework/client/package.json"))
        .version,
      mode,
      script: pavlus,
    });
  for (const size of [1000, 10000, 100000])
    for (const { name, version, script, mode } of adapters) {
      const page = await browser.newPage();
      try {
        const errors = [];
        page.on("pageerror", (e) => errors.push(e));
        page.on("websocket", () => errors.push(Error("Unexpected socket")));
        await page.route("**/*", (route) => {
          const path = new URL(route.request().url()).pathname;
          const headers = {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
          };
          if (path === "/snapshot.js")
            return route.fulfill({
              headers,
              contentType: "text/javascript",
              body: worker,
            });
          if (path === "/snapshot.wasm")
            return route.fulfill({
              headers,
              contentType: "application/wasm",
              body: wasm,
            });
          return route.fulfill({
            headers,
            contentType: "text/html",
            body: "<!doctype html><main></main>",
          });
        });
        await page.goto("http://localhost/");
        await page.addScriptTag({
          content: models + ";window.models=window.list;",
        });
        await page.addScriptTag({ content: script });
        const times = await page.evaluate(measure, {
          size,
          mode,
          scenarios,
          warmups: results.warmups,
          runs: results.runs,
        });
        if (errors.length) throw errors[0];
        console.log(size, name, times);
        results.rows.push({ size, name, version, ...times });
      } finally {
        await page.close();
      }
    }
  if (process.argv.includes("--record"))
    writeFileSync("snapshots.json", JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser.close();
}
