import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { chromium } from "playwright";
import { bundle, entries, packages } from "./adapters.mjs";

const settings = { warmups: 5, rounds: 15, updates: 31 };

async function measure({ mode, size, warmups, rounds, updates }) {
  const { dashboard, apply, command, operations } = window.models;
  const root = document.querySelector("main");
  let model = dashboard(size);
  const update = await window.list.mount(root, mode, structuredClone(model));
  const metrics = [...root.querySelectorAll(".metrics b")];
  const bars = [...root.querySelectorAll(".bars i")];
  let step = 0;
  function verify() {
    const values = [
      model.requests,
      model.online,
      model.latency + " ms",
      model.errors,
    ];
    const current = root.querySelectorAll(".metrics b");
    if (
      current.length !== 4 ||
      metrics.some(
        (el, i) => el !== current[i] || el.textContent !== String(values[i]),
      )
    )
      throw Error(
        "Incorrect metrics at step " +
          step +
          ": " +
          root.querySelector(".metrics")?.outerHTML,
      );
    const chart = root.querySelectorAll(".bars i");
    if (chart.length !== size) throw Error("Wrong number of bars");
    bars.forEach((bar, i) => {
      if (chart[i] !== bar || bar.style.height !== model.bars[i].height + "%")
        throw Error(
          "Incorrect bar " + i + " at step " + step + ": " + bar.outerHTML,
        );
    });
    const alerts = root.querySelectorAll("aside");
    if (
      alerts.length !== Number(model.alert) ||
      (model.alert && alerts[0].textContent !== "High error rate")
    )
      throw Error("Incorrect alert at step " + step);
  }

  verify();
  const medians = {};
  for (const op of operations) {
    const samples = [];
    for (let run = -warmups; run < rounds; run++) {
      const inputs = [];
      for (let i = 0; i < updates; i++) {
        const action = command(model, op, ++step);
        model = apply(model, action);
        const input = mode === "snapshot" ? model : action;
        if (run < 0) {
          await update(input);
          verify();
        } else inputs.push(input);
      }
      if (run < 0) continue;
      const start = performance.now();
      for (const input of inputs) await update(input);
      samples.push((performance.now() - start) / updates);
      verify();
    }
    samples.sort((a, b) => a - b);
    medians[op] = Number(samples[Math.floor(rounds / 2)].toFixed(5));
  }
  return medians;
}

const models = await bundle("dashboard/model.js");
const adapters = await Promise.all(
  entries.map(async ([name, pkg, file]) => ({
    name,
    version: pkg
      ? packages[pkg]
      : JSON.parse(readFileSync("../../framework/client/package.json")).version,
    script: await bundle("dashboard/" + file),
  })),
);
const browser = await chromium.launch();
const result = {
  browser: "Chromium " + browser.version(),
  cpu: cpus()[0].model,
  platform: process.platform + " " + process.arch,
  ...settings,
  runs: [],
};
try {
  for (const size of [24, 96, 1440]) {
    const run = { size, snapshot: [], targeted: [] };
    result.runs.push(run);
    for (const { name, version, script } of adapters) {
      for (const mode of ["snapshot", "targeted"]) {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e));
        try {
          await page.route("http://localhost/", (route) =>
            route.fulfill({
              contentType: "text/html",
              headers: {
                "Cross-Origin-Opener-Policy": "same-origin",
                "Cross-Origin-Embedder-Policy": "require-corp",
              },
              body: `<!doctype html><style>
              .metrics { display: grid; grid-template-columns: repeat(4, 1fr) }
              .metrics b { display: block }
              .bars { height: 100px; display: flex; align-items: end }
              .bars i { flex: 1; background: #537ded }
            </style><main></main>`,
            }),
          );
          await page.goto("http://localhost/");
          await page.addScriptTag({
            content: models + ";window.models=window.list;",
          });
          await page.addScriptTag({ content: script });
          if (errors.length) throw errors[0];
          const times = await page.evaluate(measure, {
            ...settings,
            size,
            mode,
          });
          if (errors.length) throw errors[0];
          if (Object.values(times).some((n) => !Number.isFinite(n) || n <= 0))
            throw Error("Unmeasurable update");
          run[mode].push({ name, version, ...times });
          console.log(size, name, mode, times);
        } catch (error) {
          throw new Error([size, name, mode].join(" "), { cause: error });
        } finally {
          await page.close();
        }
      }
    }
  }
  if (process.argv.includes("--record"))
    writeFileSync("dashboard.json", JSON.stringify(result, null, 2) + "\n");
} finally {
  await browser.close();
}
