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
export const reference = [
  ["docs.html", "Overview"],
  ["intro.html", "Intro"],
  ["modules.html", "Data flow"],
  ["compiler/index.html", "Compiler"],
  ["performance.html", "Performance"],
  ["rust.html", "Rust + Wasm"],
];
const compiler = [
  ["compiler/index.html", "Slides"],
  ["compiler/details/index.html", "Diagrams"],
  ["compiler/text/index.html", "ID vs position"],
  ["compiler/lists/index.html", "Keyed lists"],
  ["compiler/keys/index.html", "Nested rows"],
];
export function navigationFor(path: string, siteBase?: string) {
  const prefix = "../".repeat(path.split("/").length - 1);
  const docs = siteBase === undefined ? prefix : siteBase + "docs/";
  const kit =
    siteBase === undefined ? prefix + "../ui-kit" : siteBase + "ui-kit";
  const topic = path.startsWith("compiler/")
    ? "compiler/index.html"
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
        url === "ui-kit" ? kit : url.startsWith("https:") ? url : docs + url,
      label,
      underHood: url === "modules.html",
      compiler: url === "compiler/index.html",
      active: url === active,
      current: url === active ? "page" : null,
    }));
  }
  const inDocs = section === "docs.html";
  return {
    homeLabel: "Pavlus home",
    home: siteBase ?? prefix + "index.html",
    links: links(navigation, section),
    sections: inDocs
      ? links(reference, topic)
      : section === "guides.html"
        ? links(guides, topic)
        : null,
    sectionLabel: inDocs ? "Documentation sections" : "Guide sections",
    labs: inDocs ? links(compiler, path) : null,
  };
}
