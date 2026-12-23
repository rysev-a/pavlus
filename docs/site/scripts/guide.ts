import { readFileSync } from "node:fs";
import { bundle } from "./bundle.ts";
import { fragment, render, asset, learningPath } from "./components.ts";
import { chrome, pre, quickStartCommands } from "./page.ts";

const example = (file: string) =>
  readFileSync(
    new URL("../examples/" + file, import.meta.url),
    "utf8",
  ).trimEnd();

export async function quickStart() {
  const folder = "../../framework/client/bin/starters/frontend/";
  const starter = (file: string) =>
    readFileSync(
      new URL("../" + folder + file, import.meta.url),
      "utf8",
    ).trimEnd();
  const { scripts } = await bundle(folder + "main.ts");
  return chrome({
    title: "Quick start · Pavlus Guides",
    description:
      "Run a three-line Pavlus template, connect a click and edit the counter locally.",
    active: "guides",
    css: asset("guides.css"),
    scripts,
    body: render("quick-start", {
      counter: fragment(
        pre("counter.pavlus", starter("counter.pavlus"), {
          lang: "pavlus",
        }),
      ),
      terminal: fragment(pre("Terminal", quickStartCommands())),
      main: fragment(pre("main.ts", starter("main.ts"), { lang: "ts" })),
      index: fragment(pre("index.html", starter("index.html"))),
      config: fragment(
        pre("vite.config.mjs", starter("vite.config.mjs"), {
          lang: "ts",
        }),
      ),
      path: learningPath(),
    }),
  });
}

export function backendGuide() {
  return chrome({
    title: "Serve a book from Node.js · Pavlus Guides",
    description: "Build a single JSON route and use it in the reading list.",
    active: "backend",
    css: asset("guides.css"),
    body: render("backend-guide", {
      start: fragment(
        pre("Terminal 1", "node docs/site/examples/reading-list/server.ts"),
      ),
      request: fragment(
        pre("Terminal 2", "curl http://127.0.0.1:3030/books.json"),
      ),
      server: fragment(
        pre("server.ts", example("reading-list/server.ts"), { lang: "ts" }),
      ),
      connect: fragment(
        pre(
          "Terminal 2",
          "CATALOG_URL=http://127.0.0.1:3030 npx vite docs/site/examples/reading-list",
        ),
      ),
    }),
  });
}
