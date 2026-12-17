import { readFileSync } from "node:fs";
import { marked } from "marked";
import { chrome } from "./page.ts";

export function frontendGuide() {
  const source = readFileSync(
    new URL("../../../framework/docs/frontend-guide.md", import.meta.url),
    "utf8",
  );
  const root = "https://github.com/rysev-a/pavlus/blob/main/";
  const article = marked.parse(source, {
    async: false,
    walkTokens(token) {
      if (token.type !== "link" || !token.href.startsWith(".")) return;
      // Keep lesson links local. Source files open in the repository.
      const absolute = new URL(
        token.href,
        root + "framework/docs/frontend-guide.md",
      ).href;
      token.href =
        absolute.startsWith(root + "docs/site/") && absolute.endsWith(".html")
          ? absolute.slice((root + "docs/site/").length)
          : absolute;
    },
  });
  return chrome({
    title: "How rows update · Pavlus frontend guide",
    description:
      "Follow a keyed row through a move, a text update and a reply from a nested component.",
    active: "frontend",
    body: `<main class="wrap article">
  <a href="guide.html">← Reading list guide</a>
  ${article}
  <div class="cta-row"><a class="cta" href="compiler/lists/index.html">Try a list update</a><a class="cta primary" href="composition/index.html">Explore capture and bubbling →</a></div>
  </main>`,
  });
}
