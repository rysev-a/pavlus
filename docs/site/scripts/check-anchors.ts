// Check the local navigation and source links of every published page after docs:build.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pages } from "../pages.mjs";
import { catalogRoutes } from "../server/site.mjs";

const site = join(import.meta.dirname, "..");
const root = join(site, "../..");
const html = new Map(
  pages.map((page) => [
    page,
    readFileSync(join(site, page), "utf8").replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/gi,
      "",
    ),
  ]),
);
const failures = new Set<string>();
for (const [page, text] of html) {
  for (const [, href] of text.matchAll(/ href="([^"]+)"/g)) {
    const url = new URL(href, "https://docs.local/docs/" + page);
    const local = url.pathname.match(
      /^\/rysev-a\/pavlus\/(?:blob|tree)\/main\/(.+)$/,
    );
    if (
      url.hostname === "github.com" &&
      local &&
      !existsSync(join(root, local[1]))
    )
      failures.add(page + " → " + href);
    if (
      url.hostname !== "docs.local" ||
      catalogRoutes.includes(url.pathname.slice(1)) ||
      /^\/ui-kit(?:\/(?:blocks(?:\/tasks)?|templates(?:\/dashboard)?|button))?$/.test(
        url.pathname,
      )
    )
      continue; // UI kit
    const path = url.pathname.slice("/docs/".length);
    if (
      [
        "devtools/panel.html",
        "devtools/inventory.json",
        "devtools/orbit.json",
      ].includes(path) &&
      existsSync(join(site, path))
    )
      continue;
    const target = html.get(path);
    const anchor = url.hash.slice(1);
    // Guide chapters are selected by their hash and rendered into data-id sections.
    if (
      !target ||
      (anchor &&
        !target.includes(` id="${anchor}"`) &&
        !target.includes(` data-id="${anchor}"`))
    )
      failures.add(page + " → " + href);
  }
}
if (failures.size) throw Error("Unresolved links\n" + [...failures].join("\n"));
console.log(`Links checked on ${pages.length} documentation pages.`);
