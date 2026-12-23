import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import type { VNode } from "@pavlus/client";

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { toHtml } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { guides, navigationFor, reference } from "../frontend/navigation.ts";

export const { version } = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../package.json"), "utf8"),
) as { version: string };

export const asset = (name: string) =>
  readFileSync(join(import.meta.dirname, "../frontend", name), "utf8");

// The same compiler that builds the browser views renders static sections
// at build time. Their links work from file URLs and before any script runs.
export function render(name: string, state: object = {}) {
  return toHtml(child(name, state).view.render());
}

// Bind a server-rendered child directly, keeping its nodes in the parent tree.
export function child(name: string, state: object) {
  const view = compileToView(asset(name + ".pavlus"));
  return {
    view: { render: () => view.render({ gap: " ", ...state }), diff: () => [] },
  };
}

export function chromeWebStoreUrl(id: string | undefined) {
  if (!id) return "";
  if (!/^[a-p]{32}$/.test(id)) throw Error("Invalid Chrome extension ID");
  return `https://chromewebstore.google.com/detail/${id}`;
}

let siteClient = "";
export function installSiteClient(scripts: string) {
  siteClient = scripts;
}

export function header(path: string) {
  const routes = navigationFor(path);
  const html = render("navigation", routes);
  return html + siteClient;
}

export function learningPath() {
  return child("path", {
    lessons: guides.map(([href, name, description], i) => ({
      href,
      name,
      description,
      number: "0" + (i + 1),
    })),
  });
}

export function siteOverview() {
  const group = (title: string, links: string[][]) => ({
    title,
    items: links.map(([href, label]) => ({ href, label })),
  });
  return child("overview", {
    groups: [
      group("Guides", guides),
      group("Docs", reference),
      group("UI kit", [
        ["../ui-kit", "Elements"],
        ["../ui-kit/blocks", "Blocks"],
        ["../ui-kit/templates", "Templates"],
        ["../ui-kit/button", "Button"],
        ["../ui-kit/blocks/tasks", "Task list"],
        ["../ui-kit/templates/dashboard", "Project dashboard"],
      ]),
      group("DevTools", [
        ["devtools.html", "Try the panel"],
        ["devtools.html#install", "Installation"],
        ["devtools.html#check", "Test the connection"],
        ["devtools.html#causality", "Trace a flow"],
        ["devtools.html#dependencies", "State history"],
        ["devtools.html#fullstack", "Debug Orbit"],
      ]),
    ],
  });
}

/** Discover plugins from the same trees the workspace compiles. */
export function directory() {
  const areas = [
    [
      "core",
      "Core",
      "@pavlus/core",
      "docs.html#core",
      "Messages, effects, scoped plugin work and the dispatch loop shared by the TypeScript runtimes.",
    ],
    [
      "client",
      "Browser",
      "@pavlus/client",
      "guide.html",
      "Compose children, compile .pavlus views, and send patches to the DOM.",
    ],
    [
      "server",
      "Node.js",
      "@pavlus/server",
      "docs.html#server",
      "Route HTTP requests to handlers and carry their context through asynchronous replies.",
    ],
    [
      "rust",
      "Rust and WebAssembly",
      "Cargo workspace",
      "rust.html",
      "Render initial HTML on the server and send views and changes to a browser.",
    ],
    [
      "ui-kit",
      "Component library",
      "@pavlus/ui-kit",
      "../ui-kit",
      "Try a component, read the template and take its styles into an app.",
    ],
    [
      "debug-panel",
      "DevTools",
      "Browser extensions",
      "devtools.html",
      "Inspect messages, follow effects and replay a recording offline.",
    ],
  ];
  return child("directory", {
    areas: areas.map(([dir, title, name, guide, text]) => {
      const path = "framework/" + dir;
      const source = "https://github.com/rysev-a/pavlus/tree/main/" + path;
      const sub = dir === "rust" ? "" : "/src/plugins";
      const names =
        dir === "rust"
          ? ["compiler", "runtime", "live"]
          : ["client", "server"].includes(dir)
            ? readdirSync(join(import.meta.dirname, "../../..", path, sub), {
                withFileTypes: true,
              })
                .filter((f) => f.isDirectory())
                .map((f) => f.name)
                .sort()
            : [];
      return {
        title,
        name,
        path,
        source,
        text,
        guide,
        plugins: names.map((name) => ({
          name,
          url: source + sub + "/" + name,
        })),
      };
    }),
  });
}

// Adapt build-time output from the syntax highlighter and SVG generators
// to child views. Text and attributes are escaped by the same SSR renderer.
export function fragment(html: string) {
  function children(parent: DefaultTreeAdapterMap["parentNode"]): VNode[] {
    return parent.childNodes.flatMap<VNode>((node) => {
      if ("value" in node) return [{ t: "text", text: node.value }];
      if (!("tagName" in node)) return [];
      return [
        {
          t: "el",
          tag: node.tagName,
          events: {},
          attrs: Object.fromEntries(
            node.attrs.map((a) => [
              a.prefix ? a.prefix + ":" + a.name : a.name,
              a.value,
            ]),
          ),
          children: children(node),
        },
      ];
    });
  }
  return {
    view: { render: () => children(parseFragment(html)), diff: () => [] },
  };
}
