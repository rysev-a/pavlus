import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { bundle } from "./adapters.mjs";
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
    "profile",
    "--target-dir",
    "target",
  ],
  { cwd },
);
const bytes = readFileSync(
  cwd + "/target/wasm32-unknown-unknown/snapshot/cache_guide.wasm",
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({
    content: await bundle("../site/frontend/snapshot-data.ts"),
  });
  const results = await page.evaluate(async (binary) => {
    const module = await WebAssembly.compile(binary);
    const encoder = new TextEncoder(),
      decoder = new TextDecoder();
    const results = [];
    for (const size of [1000, 10000, 100000]) {
      let times = [];
      const wasm = new WebAssembly.Instance(module, {
        env: { checkpoint: () => times.push(performance.now()) },
      }).exports;
      const samples = [];
      for (let i = -1; i < 14; i++) {
        const model = window.list.snapshot(size, "both", i % 2 === 0);
        times = [performance.now()];
        const json = JSON.stringify(model);
        times.push(performance.now());
        const input = encoder.encode(json);
        times.push(performance.now());
        const ptr = wasm.reserve(input.length);
        new Uint8Array(wasm.memory.buffer, ptr, input.length).set(input);
        times.push(performance.now());
        if (i < 0) {
          wasm.render();
          continue;
        }
        const length = wasm.diff();
        times.push(performance.now());
        const edits = JSON.parse(
          decoder.decode(
            new Uint8Array(wasm.memory.buffer, wasm.result(), length),
          ),
        );
        times.push(performance.now());
        if (edits.length !== 2 || times.length !== 10)
          throw Error("Invalid profile");
        if (i >= 4) samples.push(times);
      }
      const metrics = [
        "stringify",
        "utf8",
        "copy",
        "parse",
        "prepare",
        "diff",
        "serializePatches",
        "cleanup",
        "readPatches",
      ];
      function median(a, b) {
        const values = samples.map((t) => t[b] - t[a]).sort((a, b) => a - b);
        return +(0.5 * (values[4] + values[5])).toFixed(2);
      }
      results.push({
        size,
        ...Object.fromEntries(metrics.map((key, i) => [key, median(i, i + 1)])),
        input: median(0, 4),
        total: median(0, 9),
      });
    }
    return results;
  }, new Uint8Array(bytes));
  console.table(results);
} finally {
  await browser.close();
}
