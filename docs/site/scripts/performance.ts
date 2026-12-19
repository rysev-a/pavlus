import results from "../../benchmarks/results.json" with { type: "json" };
import { asset, render } from "./components.ts";
import { chrome, pre } from "./page.ts";

const operations = ["insert", "edit", "move", "clear"] as const;

export function performancePage() {
  const size = results.size.toLocaleString("en-US");
  const frameworks = results.frameworks.map((row) => ({
    ...row,
    timings: operations.map((key) => ({
      key,
      value: row[key].toFixed(3),
      max: Math.max(...results.frameworks.map((other) => other[key])),
    })),
  }));
  return chrome({
    title: "Keyed list performance · Pavlus Docs",
    description:
      "Compare six implementations of the same keyed list update in Chromium.",
    active: "performance",
    css: asset("guides.css") + asset("performance.css"),
    body: `<main class="wrap walkthrough">
      <span class="part-badge">Performance · Browser</span>
      <h1>Updating ${size} keyed rows</h1>
      <p class="lead">How long does it take to insert a list, edit one name, move the last row to the front or clear the list?</p>
      ${render("timings", { frameworks })}
      <p class="machine">${results.browser} · ${results.cpu} · ${results.platform}</p>
      <h2>What the test measures</h2>
      <p>Each framework starts with an empty list in its own headless Chromium page. Each round inserts ${size} rows, replaces the middle row with a new object, moves the last row to the front and removes every row. Each update receives a whole array and uses stable numeric IDs.</p>
      <p>The timer starts when the framework receives the array and stops when the DOM update completes. After every operation the test checks the row count, order and text. It also checks that the same list elements survive edits and moves.</p>
      <p>Each cell shows the median of ${results.runs} runs after ${results.warmups} warmups. This measures a warm update. It excludes bundle loading, initial app setup, data preparation, checks, layout and screen paint. Small differences can vary across runs and machines.</p>
      <p>All six builds use production settings. Angular compiles its template at runtime before measurement. Solid reconciles a store by ID. React and Svelte flush synchronously, Vue awaits its next tick and Pavlus runs its store, compiled diff and DOM plugin.</p>
      <a href="compiler/lists/index.html">Inspect the patches for a move and an edit →</a>
      <h2>Run it yourself</h2>
      <p>From the Pavlus repository root, use Node.js 24 and npm. The benchmark installs its framework dependencies separately. The normal docs build reads the saved results.</p>
      ${pre("Terminal", "npm ci\nnpx playwright install chromium\ncd docs/benchmarks\nnpm ci\nnpm test")}
      <p>Use <code>npm test -- --record</code> to replace the saved measurements, then run <code>npm run docs:build</code> from the root to update this page.</p>
      <a href="https://github.com/rysev-a/pavlus/tree/main/docs/benchmarks">View all six implementations ↗</a>
    </main>`,
  });
}
