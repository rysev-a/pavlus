import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { chromium } from "playwright";
import { bundle } from "./adapters.mjs";
import { bytes } from "./wasm-build.mjs";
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
  await page.addScriptTag({ content: await bundle("store-plugin.js") });
  const rows = await page.evaluate(async (binary) => {
    const module = await WebAssembly.compile(binary);
    const results = [];
    for (const size of [1000, 10000, 100000]) {
      const paths = [false, true].map((retained) => {
        const root = document.body.appendChild(document.createElement("main"));
        const model = {
          rows: Array.from({ length: size }, (_, i) => ({
            id: i + 1,
            name: "Row " + (i + 1),
          })),
        };
        const app = window.list.mount(root, module, retained, model);
        const original = Array.from(root.querySelectorAll("ul > li"));
        if (original.length !== size) throw Error("Invalid mount");
        return { app, root, original, samples: [] };
      });
      for (let i = 0; i < 14; i++) {
        const front = i % 2 === 0;
        const name = front ? (i === 0 ? "Привет 🦀" : "Edited") : "Row 2";
        const command = {
          from: front ? size - 1 : 0,
          to: front ? 0 : size - 1,
          edit: front ? 2 : 1,
          name,
        };
        for (const path of i % 4 < 2 ? paths : [...paths].reverse()) {
          const start = performance.now();
          path.app.dispatch(command);
          if (i >= 4) path.samples.push(performance.now() - start);
        }
        for (const { root, original } of paths) {
          const nodes = root.querySelectorAll("ul > li");
          if (nodes.length !== size) throw Error("Invalid length");
          for (let j = 0; j < size; j++) {
            const pos = front ? (j + size - 1) % size : j;
            if (
              nodes[j] !== original[pos] ||
              nodes[j].textContent !== (pos === 1 ? name : "Row " + (pos + 1))
            )
              throw Error("Incorrect row " + j);
          }
        }
      }
      const { app, root, original } = paths[1];
      app.dispatch({ insert: 1, key: size + 1, name: "<b>new</b>" });
      const list = root.firstElementChild;
      if (
        list.children[1].textContent !== "<b>new</b>" ||
        list.children[1].childElementCount
      )
        throw Error("Unsafe insertion");
      app.dispatch({ remove: 1 });
      app.dispatch({ from: 0, to: 0, edit: 0, name: "edited" });
      if (
        list.children.length !== size ||
        list.firstElementChild !== original[0] ||
        original[0].textContent !== "edited"
      )
        throw Error("Invalid targeted update");
      const [json, plugin] = paths.map(({ samples, app, root }) => {
        app.remove();
        root.remove();
        samples.sort((a, b) => a - b);
        return +((samples[4] + samples[5]) / 2).toFixed(2);
      });
      results.push({ size, json, plugin });
    }
    return results;
  }, new Uint8Array(bytes));
  console.table(rows);
  if (process.argv.includes("--record"))
    writeFileSync(
      "store-plugin.json",
      JSON.stringify(
        {
          browser: "Chromium " + browser.version(),
          cpu: cpus()[0].model,
          rows,
        },
        null,
        2,
      ) + "\n",
    );
} finally {
  await browser.close();
}
