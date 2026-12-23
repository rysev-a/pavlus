import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { chromium } from "playwright";
import { bundle, entries, packages } from "./adapters.mjs";

const wasm = process.argv.includes("--wasm")
  ? await import("./wasm-build.mjs")
  : null;

const read = (file) => readFileSync(file, "utf8");
const workloads = [
  { size: 1000, warmups: 10, runs: 40, edits: 11 },
  { size: 10000, warmups: 4, runs: 15, edits: 11 },
  { size: 100000, warmups: 2, runs: 7, edits: 11 },
];

async function measure({ size, warmups, runs, mode, edits }) {
  const root = document.querySelector("main");
  const replace = await window.list.mount(root, mode);
  await replace(mode === "snapshot" ? [] : { type: "clear" });
  const samples = { insert: [], edit: [], move: [], clear: [] };
  const middle = Math.floor(size / 2);
  for (let i = -warmups; i < runs; i++) {
    const update = async (op, inputs, original, editedName = "Edited") => {
      const start = performance.now();
      for (const input of inputs) await replace(input);
      const elapsed = (performance.now() - start) / inputs.length;
      if (i >= 0) samples[op].push(elapsed);
      const count = op === "clear" ? 0 : size;
      const nodes = [...root.querySelectorAll("ul > li")];
      if (nodes.length !== count)
        throw Error(
          op +
            " count " +
            nodes.length +
            " vs " +
            count +
            " " +
            root.innerHTML.slice(0, 200),
        );
      for (let j = 0; j < nodes.length; j++) {
        const id = op === "move" ? (j + size - 1) % size : j;
        const expected =
          op !== "insert" && id === middle ? editedName : "Row " + id;
        if (nodes[j].textContent !== expected)
          throw Error(op + " text at " + j);
        if (original && nodes[j] !== original[id])
          throw Error(op + " replaced node " + id);
      }
      return nodes;
    };
    const rows = Array.from({ length: size }, (_, id) => ({
      id,
      name: "Row " + id,
    }));
    const snapshot = mode === "snapshot";
    const original = await update("insert", [
      snapshot ? rows : { type: "insert", rows },
    ]);
    // Distinct edited records prevent a mutable store from changing later inputs.
    // Warm up with individual edits too, checking identity before timing batches.
    const names = Array.from({ length: edits }, (_, j) =>
      j === edits - 1 ? "Edited" : "Edit " + j,
    );
    const inputs = names.map((name) => {
      return snapshot
        ? rows.with(middle, { id: middle, name })
        : { type: "edit", index: middle, name };
    });
    if (i < 0) {
      for (const [index, input] of inputs.entries())
        await update("edit", [input], original, names[index]);
    } else await update("edit", inputs, original);
    const edited = inputs.at(-1);
    await update(
      "move",
      [
        snapshot
          ? [edited.at(-1), ...edited.slice(0, -1)]
          : { type: "move", from: size - 1, to: 0 },
      ],
      original,
    );
    await update("clear", [snapshot ? [] : { type: "clear" }]);
  }
  return samples;
}

const browser = await chromium.launch();
const environment = {
  browser: "Chromium " + browser.version(),
  cpu: cpus()[0].model,
  platform: process.platform + " " + process.arch,
};
try {
  const measurements = [];
  for (const settings of workloads) {
    const results = { ...settings, snapshot: [], targeted: [] };
    measurements.push(results);
    console.log(settings.size, "keyed rows");
    for (const [name, pkg, file] of [
      ...(wasm ? [["Pavlus Wasm", null, "wasm.js"]] : []),
      ...entries,
      ["Vanilla", null, "vanilla.js"],
    ]) {
      const version =
        name === "Vanilla"
          ? browser.version()
          : pkg
            ? packages[pkg]
            : JSON.parse(read("../../framework/client/package.json")).version;
      const script = await bundle(file);
      for (const mode of name === "Vanilla"
        ? ["targeted"]
        : ["snapshot", "targeted"]) {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e));
        try {
          // Cross-origin isolation enables high-resolution timers for sub-millisecond edits.
          await page.route("**/*", (route) =>
            wasm && route.request().url().endsWith("/rows.wasm")
              ? route.fulfill({ contentType: "application/wasm", body: wasm.bytes })
              : route.fulfill({
                  contentType: "text/html",
                  headers: {
                    "Cross-Origin-Opener-Policy": "same-origin",
                    "Cross-Origin-Embedder-Policy": "require-corp",
                  },
                  body: "<!doctype html><main></main>",
                }),
          );
          await page.goto("http://localhost/");
          await page.addScriptTag({ content: script });
          if (errors.length) throw errors[0];
          const samples = await page.evaluate(measure, { ...settings, mode });
          if (errors.length) throw errors[0];
          const medians = {};
          for (const [op, times] of Object.entries(samples)) {
            times.sort((a, b) => a - b);
            const left = Math.floor((times.length - 1) / 2);
            const right = Math.floor(times.length / 2);
            medians[op] = Number(((times[left] + times[right]) / 2).toFixed(5));
          }
          if (name === "Vanilla") results.nativeClear = medians.clear;
          else results[mode].push({ name, version, ...medians });
          console.log(
            mode,
            name,
            version,
            name === "Vanilla" ? { clear: medians.clear } : medians,
          );
        } catch (error) {
          throw new Error(name + " failed", { cause: error });
        } finally {
          await page.close();
        }
      }
    }
  }
  const [base, ...larger] = measurements;
  const results = { ...base, ...environment, larger };
  if (process.argv.includes("--record")) {
    writeFileSync("results.json", JSON.stringify(results, null, 2) + "\n");
  }
} finally {
  await browser.close();
}
