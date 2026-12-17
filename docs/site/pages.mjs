// Each walkthrough has a published path, title and Pavlus browser entry.
export const labs = [
  [
    "compiler/index.html",
    "From a string to a function",
    "compiler/frontend/slides.ts",
  ],
  [
    "compiler/details/index.html",
    "Compiler diagrams",
    "compiler/frontend/details.ts",
  ],
  ["compiler/text/index.html", "Text updates", "compiler/frontend/text.ts"],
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

// Paths relative to the published docs/ directory. Also checked offline.
export const pages = [
  "index.html",
  "intro.html",
  "guide.html",
  "routing.html",
  "rust.html",
  "devtools.html",
  "server.html",
  "frontend.html",
  ...labs.map(([path]) => path),
  "docs.html",
  "about.html",
  "modules.html",
];
