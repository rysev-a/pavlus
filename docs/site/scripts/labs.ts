import { renderLab } from "../server/lab.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilerRedirect, labs } from "../pages.mjs";
import { bundle } from "./bundle.ts";
import { asset, header } from "./components.ts";

export async function buildLabs(site: string) {
  for (const [path, title, entry] of labs) {
    const { scripts, css, js } = await bundle(entry);
    const full = path === "compiler/details/index.html";
    const description = {
      "compiler/details/index.html":
        "Explore how the parser builds a tree, tracks data dependencies and generates DOM patches.",
      "compiler/lists/index.html":
        "Move, edit and delete keyed rows and inspect the resulting DOM patches.",
      "compiler/keys/index.html":
        "Follow a text update through three nested templates.",
      "composition/index.html":
        "Follow a message into a child and its effects back to the plugins.",
    }[path];
    const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${description}">
<link rel="icon" href="data:,">
<title>${title} · Pavlus</title>
<script>
if (window !== window.top && new URLSearchParams(location.search).has("embed")) {
  document.documentElement.classList.add("embedded");
  document.documentElement.dataset.theme = "light";
}
</script>
<style>${css}
${asset("navigation.css")}
${asset("syntax.css")}</style>
</head>
<body${full ? ' class="fullstage"' : ""}>
${header(path)}
${full ? `<noscript><article><h1>${title}</h1><p>${description}</p><a href="../lists/index.html">Keyed lists</a></article></noscript>` : ""}
${await renderLab(js, path)}
${scripts}
</body>
</html>`;
    mkdirSync(join(site, path, ".."), { recursive: true });
    writeFileSync(join(site, path), page);
  }
  writeFileSync(join(site, "compiler/index.html"), compilerRedirect("../docs.html#part1"));
}
