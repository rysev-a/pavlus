import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { transformSync } from "@babel/core";
import solid from "babel-preset-solid";
import { compileTemplate } from "@pavlus/client/compiler";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "svelte/compiler";

const read = (file) => readFileSync(file, "utf8");
const packages = JSON.parse(read("package.json")).dependencies;
const entries = [
  ["Angular", "@angular/core", "angular.js"],
  ["Pavlus", null, "pavlus.js"],
  ["React", "react", "react.jsx"],
  ["Solid", "solid-js", "solid.jsx"],
  ["Svelte", "svelte", "svelte.js"],
  ["Vue", "vue", "vue.js"],
];
const settings = { size: 1000, warmups: 10, runs: 40 };

async function bundle(file) {
  const result = await build({
    entryPoints: [file],
    write: false,
    globalName: "list",
    platform: "browser",
    bundle: true,
    minify: true,
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"production"',
      __VUE_OPTIONS_API__: "true",
      __VUE_PROD_DEVTOOLS__: "false",
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
      ngDevMode: "false",
    },
    plugins: [
      {
        name: "views",
        setup(build) {
          build.onLoad({ filter: /\.pavlus$/ }, ({ path }) => ({
            contents: compileTemplate(read(path)),
          }));
          build.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
            contents: compile(read(path), {
              filename: path,
              generate: "client",
              dev: false,
            }).js.code,
          }));
          build.onLoad({ filter: /solid\.jsx$/ }, ({ path }) => ({
            contents: transformSync(read(path), {
              presets: [solid],
              configFile: false,
              babelrc: false,
            }).code,
          }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}

async function measure({ size, warmups, runs }) {
  const root = document.querySelector("main");
  const replace = await window.list.mount(root);
  await replace([]);
  const samples = { insert: [], edit: [], move: [], clear: [] };
  const middle = Math.floor(size / 2);
  for (let i = -warmups; i < runs; i++) {
    // All adapters receive a whole list. Time through the DOM commit, excluding verification.
    const update = async (op, rows, original) => {
      const start = performance.now();
      await replace(rows);
      const elapsed = performance.now() - start;
      if (i >= 0) samples[op].push(elapsed);
      const nodes = [...root.querySelectorAll("ul > li")];
      if (nodes.length !== rows.length)
        throw Error(
          op +
            " count " +
            nodes.length +
            " vs " +
            rows.length +
            " " +
            root.innerHTML.slice(0, 200),
        );
      for (let j = 0; j < nodes.length; j++) {
        const id = op === "move" ? (j + size - 1) % size : j;
        const expected =
          op !== "insert" && id === middle ? "Edited" : "Row " + id;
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
    const original = await update("insert", rows);
    const edited = rows.with(middle, { id: middle, name: "Edited" });
    await update("edit", edited, original);
    await update("move", [edited.at(-1), ...edited.slice(0, -1)], original);
    await update("clear", []);
  }
  return samples;
}

const browser = await chromium.launch();
const results = {
  ...settings,
  browser: "Chromium " + browser.version(),
  cpu: cpus()[0].model,
  platform: process.platform + " " + process.arch,
  frameworks: [],
};
try {
  for (const [name, pkg, file] of entries) {
    const version = pkg
      ? packages[pkg]
      : JSON.parse(read("../../framework/client/package.json")).version;
    const script = await bundle(file);
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e));
    try {
      // Cross-origin isolation enables high-resolution timers for sub-millisecond edits.
      await page.route("**/*", (route) =>
        route.fulfill({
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
      const samples = await page.evaluate(measure, settings);
      if (errors.length) throw errors[0];
      const medians = {};
      for (const [op, times] of Object.entries(samples)) {
        times.sort((a, b) => a - b);
        const left = Math.floor((times.length - 1) / 2);
        const right = Math.floor(times.length / 2);
        medians[op] = Number(((times[left] + times[right]) / 2).toFixed(3));
      }
      results.frameworks.push({ name, version, ...medians });
      console.log(name, version, medians);
    } catch (error) {
      throw new Error(name + " failed", { cause: error });
    } finally {
      await page.close();
    }
  }
  if (process.argv.includes("--record")) {
    writeFileSync("results.json", JSON.stringify(results, null, 2) + "\n");
  }
} finally {
  await browser.close();
}
