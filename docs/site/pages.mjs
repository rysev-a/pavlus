// Each walkthrough has a published path, title and Pavlus browser entry.
export const labs = [
  [
    "compiler/details/index.html",
    "Compiler diagrams",
    "compiler/frontend/details.ts",
  ],
  ["compiler/lists/index.html", "Keyed lists", "compiler/frontend/lists.ts"],
  [
    "compiler/keys/index.html",
    "Calculating DOM positions for keyed rows",
    "compiler/frontend/keys.ts",
  ],
  [
    "composition/index.html",
    "Capture and bubbling",
    "composition/frontend/main.ts",
  ],
];

// Keep bookmarks to the old slide deck working on disk and on static hosts.
export function compilerRedirect(href, lang = "en") {
  const label = lang === "ru" ? "Шаблонизатор" : "Template engine";
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8">
<meta http-equiv="refresh" content="0;url=${href}">
<title>${label} · Pavlus</title><a href="${href}">${label}</a></html>`;
}

// Paths relative to the published docs/ directory. Also checked offline.
export const pages = [
  "index.html",
  "guides.html",
  "intro.html",
  "development.html",
  "guide.html",
  "drag-drop.html",
  "routing.html",
  "rust.html",
  "devtools.html",
  "backend.html",
  "orbit.html",
  "orbit-guide.html",
  "workshop.html",
  "performance.html",
  ...labs.map(([path]) => path),
  "docs.html",
  "about.html",
  "modules.html",
];
