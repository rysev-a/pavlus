const navigation = [
  ["docs.html", "Docs"],
  ["ui-kit", "UI kit"],
  ["devtools.html", "DevTools"],
  ["https://github.com/rysev-a/pavlus", "GitHub ↗"],
];
const lessons = [
  ["docs.html", "Overview"],
  ["intro.html", "Intro"],
  ["guide.html", "Reading list"],
  ["routing.html", "Routing"],
  ["frontend.html", "Keyed rows"],
  ["composition/index.html", "Composition"],
  ["compiler/index.html", "Compiler"],
  ["server.html", "Node.js"],
  ["rust.html", "Rust + Wasm"],
  ["modules.html", "Data flow"],
];
const compiler = [
  ["docs.html", "← Docs overview"],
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
  const section = ["index.html", "ui-kit", "devtools.html"].includes(path)
    ? path
    : "docs.html";
  function links(list: string[][], active: string) {
    return list.map(([url, label]) => ({
      href:
        url === "ui-kit" ? kit : url.startsWith("https:") ? url : docs + url,
      label,
      active: url === active,
      current: url === active ? "page" : null,
    }));
  }
  return {
    home: siteBase ?? prefix + "index.html",
    links: links(navigation, section),
    sections:
      section === "docs.html"
        ? links(path.startsWith("compiler/") ? compiler : lessons, path)
        : null,
  };
}
