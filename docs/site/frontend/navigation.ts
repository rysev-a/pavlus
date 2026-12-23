import { documentLink } from "./paths.ts";
const navigation = [
  ["guides.html", "Guides"],
  ["docs.html", "Docs"],
  ["ui-kit", "UI kit"],
  ["devtools.html", "DevTools"],
  ["https://github.com/rysev-a/pavlus", "GitHub ↗"],
];
export const guides = [
  [
    "guides.html",
    "Quick start",
    "Write a three-line template and count pages with a click.",
  ],
  [
    "guide.html",
    "Reading list",
    "Build a shelf, update its state and load another book.",
  ],
  [
    "drag-drop.html",
    "Drag and drop",
    "Reorder a keyed list with a single wrapper.",
  ],
  [
    "composition/index.html",
    "Composition",
    "Follow a message into a card and its effects back to the parent.",
  ],
  [
    "routing.html",
    "Routing",
    "Match nested paths and open a book from its URL.",
  ],
  [
    "backend.html",
    "Backend",
    "Serve a book from Node.js and connect your reading list.",
  ],
  [
    "orbit-guide.html",
    "Orbit",
    "Build a live feed with PostgreSQL and WebSockets.",
  ],
];
const engine = "docs.html#part1";
export const reference = [
  ["docs.html", "Overview"],
  ["intro.html", "Intro"],
  ["development.html", "Development"],
  ["modules.html", "Data flow"],
  [engine, "Compiler"],
  ["performance.html", "Performance"],
  ["rust.html", "Rust + Wasm"],
];
export function navigationFor(path: string, siteBase?: string) {
  const prefix = "../".repeat(path.split("/").length - 1);

  const kit =
    siteBase === undefined ? prefix + "../ui-kit" : siteBase + "ui-kit";
  const topic = path.startsWith("compiler/")
    ? engine
    : ["orbit.html", "workshop.html"].includes(path)
      ? "orbit-guide.html"
      : path;
  const section = ["index.html", "ui-kit", "devtools.html"].includes(path)
    ? path
    : guides.some(([url]) => url === topic)
      ? "guides.html"
      : "docs.html";
  function links(list: string[][], active: string) {
    return list.map(([url, label]) => ({
      href:
        url === "ui-kit"
          ? kit
          : url.startsWith("https:")
            ? url
            : siteBase === undefined
              ? prefix + url
              : documentLink(url, "index.html", siteBase),
      label,
      active: url === active,
      current: url === active ? "page" : null,
    }));
  }
  const inDocs = section === "docs.html";
  const sections = inDocs
    ? links(reference, topic)
    : section === "guides.html"
      ? links(guides, topic)
      : null;
  const outline = path === "devtools.html"
    ? "tools-menu"
    : path === "docs.html" || path === "development.html"
      ? "menu"
      : null;
  return {
    homeLabel: "Pavlus home",
    home: siteBase ?? prefix + "index.html",
    links: links(navigation, section),
    sections,
    outline,
    showSectionRow: !!(sections || outline),
    sectionLabel: inDocs ? "Documentation sections" : "Guide sections",
  };
}
