import { chromium } from "playwright";
import { bundle } from "./adapters.mjs";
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
  await page.addScriptTag({ content: await bundle("commit.js") });
  await page.evaluate(() => { window.runtime = window.list; });
  await page.addScriptTag({ content: await bundle("commit.js", true) });
  const results = await page.evaluate(() => {
    const results = [];
    for (const writes of [1, 4])
      for (const size of [1, 1000, 10000]) {
        const paths = ["reply", "commit", "compiled"].map((mode) => {
          const root = document.body.appendChild(
            document.createElement("main"),
          );
          const adapter = mode === "compiled" ? window.list : window.runtime;
          const app = adapter.mount(root, mode, size, writes);
          const row = root.querySelectorAll("li")[Math.floor(size / 2)];
          return { root, app, row, samples: [] };
        });
        const inputs = Array.from({ length: 500 }, (_, i) => ({
          id: "edit",
          payload: "Edit " + i,
        }));
        for (let i = 0; i < 24; i++) {
          const startIndex = i % paths.length;
          const order = paths.slice(startIndex).concat(paths.slice(0, startIndex));
          for (const { app, root, row, samples } of order) {
            const start = performance.now();
            for (const input of inputs) app.dispatch(input);
            const elapsed = performance.now() - start;
            if (i >= 4) samples.push((1000 * elapsed) / inputs.length);
            if (
              row.textContent !== "Edit 499" ||
              root.querySelectorAll("li")[Math.floor(size / 2)] !== row
            )
              throw Error("Row mismatch");
          }
        }
        const [reply, commit, compiled] = paths.map(({ app, root, samples }) => {
          app.dispose();
          root.remove();
          samples.sort((a, b) => a - b);
          return +((samples[9] + samples[10]) / 2).toFixed(2);
        });
        results.push({ size, writes, reply, commit, compiled });
      }
    return results;
  });
  console.log(browser.version(), "microseconds per message");
  console.table(results);
} finally {
  await browser.close();
}
