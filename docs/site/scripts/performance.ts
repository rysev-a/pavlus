import { readFileSync } from "node:fs";
import { bundle } from "./bundle.ts";
import { renderToString } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { fragment, asset, render } from "./components.ts";
import { initial, runs, select } from "../frontend/performance-app.ts";
import { chrome, pre } from "./page.ts";

export async function performancePage() {
  const access: { id: string; reads: string; writes: string }[] = [];
  const { scripts } = await bundle(
    "frontend/performance.ts",
    (file, handlers) => {
      if (!file.endsWith("/examples/list-updates/main.ts")) return;
      for (const { id, reads, writes } of handlers)
        access.push({
          id,
          reads: reads.join(", ") || "—",
          writes: writes.join(", ") || "—",
        });
    },
  );
  if (!access.length) throw Error("Missing compiled list handlers");
  const source = (file: string) =>
    readFileSync(
      new URL("../examples/list-updates/" + file, import.meta.url),
      "utf8",
    ).trimEnd();

  const table = renderToString(
    compileToView(asset("timings.pavlus")),
    select(initial),
  );
  return chrome({
    title: "DOM update performance · Pavlus Docs",
    description:
      "Compare keyed lists and dashboard updates across six frameworks, using snapshots or targeted changes.",
    active: "performance",
    scripts,
    css: asset("guides.css") + asset("performance.css"),
    body: `<main class="wrap walkthrough performance"><div id="benchmarks">${table}</div>${render(
      "performance",
      {
        access,
        runsBySize: runs.map((run) => ({
          size: run.size.toLocaleString("en-US"),
          native: run.nativeClear,
          runs: run.runs,
          warmups: run.warmups,
        })),
        edits: runs[0].edits,
        template: fragment(
          pre("rows.pavlus", source("rows.pavlus"), { lang: "pavlus" }),
        ),
        example: fragment(pre("main.ts", source("main.ts"), { lang: "ts" })),
        terminal: fragment(
          pre(
            "Terminal",
            "npm ci\nnpx playwright install chromium\ncd docs/benchmarks\nnpm ci\nnpm test",
          ),
        ),
      },
    )}</main>`,
  });
}
