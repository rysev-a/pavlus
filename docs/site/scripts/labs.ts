import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { labs } from "../pages.mjs";
import { bundle } from "./bundle.ts";
import { asset, header } from "./components.ts";

export async function buildLabs(site: string) {
  for (const [path, title, entry] of labs) {
    const { scripts, css } = await bundle(entry);
    const full =
      path === "compiler/index.html" || path === "compiler/details/index.html";
    const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="data:,">
<title>${title} · Pavlus</title>
<style>${css}
${asset("navigation.css")}
${asset("syntax.css")}</style>
</head>
<body${full ? ' class="fullstage"' : ""}>
${header(path)}
${scripts}
</body>
</html>`;
    mkdirSync(join(site, path, ".."), { recursive: true });
    writeFileSync(join(site, path), page);
  }
}
