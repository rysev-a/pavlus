import { chromium } from "playwright";
import { build } from "esbuild";
import { pavlus } from "@pavlus/client/vite";

// Keep the compiled dispatch and store identical. Only the template module's
// write plan changes. One input binding changes in a shared immutable object.
async function bundle(size, linked) {
  const plugin = pavlus({ applications: true });
  plugin.configResolved({ isProduction: true });
  const ctx = { error(message) { throw Error(message); } };
  const app = plugin.transform.call(ctx, `
    import { compileApp, createApp } from "@pavlus/client";
    import { storeEffector as store } from "@pavlus/client/plugins/store";
    import view from "./form.pavlus";
    export function mount(root) {
      const initial = { form: Object.fromEntries(Array.from({length:${size}}, (_, i) => ["f"+i, "old"])) };
      const plan = compileApp({
        initial, view,
        handlers: { edit: m => [store.set("form.f0", m.payload)] },
        render: ["edit"],
      });
      return createApp({ ...plan, mount:root });
    }
  `, "bench.js");
  const template = Array.from({ length: size }, (_, i) =>
    "input(value=form.f" + i + ")").join("\n");
  const result = await build({
    stdin: { contents: app.code, resolveDir: process.cwd() },
    bundle: true, minify: true, write: false, globalName: linked ? "linked" : "baseline",
    plugins: [{
      name: "form",
      setup(build) {
        build.onResolve({ filter: /form\.pavlus/ }, ({ path }) => ({ path, namespace: "form" }));
        build.onLoad({ filter: /.*/, namespace: "form" }, ({ path }) => {
          const id = linked ? path : path.split("?")[0];
          const { code } = plugin.transform.call(ctx, template, id);
          if (code.includes("bindingMask") !== linked) throw Error("Unexpected specialization");
          return { contents: code, resolveDir: process.cwd() };
        });
      },
    }],
  });
  return result.outputFiles[0].text;
}

const browser = await chromium.launch();
try {
  const rows = [];
  for (const size of [8, 32, 128]) {
    const page = await browser.newPage();
    await page.route("http://localhost/", route => route.fulfill({
      contentType: "text/html", body: "<!doctype html><body>",
      headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" },
    }));
    await page.goto("http://localhost/");
    for (const linked of [false, true])
      await page.addScriptTag({ content: await bundle(size, linked) });
    rows.push(await page.evaluate(size => {
      const cases = [window.baseline, window.linked].map(adapter => {
        const root = document.body.appendChild(document.createElement("main"));
        const app = adapter.mount(root);
        return { root, app, inputs: [...root.children], samples: [] };
      });
      const edits = Array.from({length: 500}, (_, i) => ({ id: "edit", payload: "value" + i }));
      for (let i = 0; i < 24; i++) {
        for (const { root, app, inputs, samples } of i % 2 ? cases : [...cases].reverse()) {
          const start = performance.now();
          for (const edit of edits) app.dispatch(edit);
          const elapsed = performance.now() - start;
          if (i >= 4) samples.push(elapsed * 1000 / edits.length);
          if (inputs.length !== size || inputs.some((input, j) =>
            root.children[j] !== input || input.value !== (j ? "old" : "value499")))
            throw Error("Wrong input value or identity");
        }
      }
      const [baseline, linked] = cases.map(({ app, samples }) => {
        app.dispose();
        samples.sort((a,b) => a-b);
        return +((samples[9]+samples[10])/2).toFixed(3);
      });
      return { size, baseline, linked };
    }, size));
    await page.close();
  }
  console.log(browser.version(), "microseconds per edit");
  console.table(rows);
} finally {
  await browser.close();
}
