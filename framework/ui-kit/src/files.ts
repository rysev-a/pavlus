import baseline from "./base.css?raw";
import { listing } from "../../../docs/site/scripts/highlight.ts";
import { english, type Labels } from "./labels.ts";
import type { Entry } from "./catalog.ts";

const files = import.meta.glob<string>(
  "./{elements,blocks,templates}/*.{ts,pavlus,css}",
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

// Follow the same imports as the preview, including each nested block once.
export function sources(entry: Entry, labels: Labels = english) {
  const included: Partial<Labels> = {};
  const result = new Map<string, string>();
  function visit(dir: string, slug: string) {
    const key = dir + "/" + slug;
    if (result.has(key + ".pavlus")) return;
    Object.assign(included, { [slug]: labels[slug as keyof Labels] });
    for (const ext of [".pavlus", ".ts", ".css"]) {
      const path = key + ext;
      const text = files["./" + path];
      if (!text) throw Error("Missing example source: " + path);
      result.set(path, text);
    }
    for (const [, folder, name] of result
      .get(key + ".pavlus")!
      .matchAll(/from "\.\.\/(elements|blocks)\/([\w-]+)\.pavlus"/g))
      visit(folder, name);
  }
  visit(entry.section, entry.slug);
  const key = entry.section + "/" + entry.slug;
  result.set(
    "labels.ts",
    `export const labels = ${JSON.stringify(included, null, 2)};
export type Labels = typeof labels;
`,
  );
  result.set("base.css", baseline);
  result.set(
    "main.ts",
    `import "./base.css";
import { createApp, paintOnWrite, viewOf, type ComponentFn } from "@pavlus/client";
import { DomPlugin, createStorePlugin } from "@pavlus/client/plugins";
import example from "./${key}.ts";
import { labels } from "./labels.ts";

type State = typeof example.initial;
const handle: ComponentFn<State> = example.dispatch;
const view = viewOf<State>(example.view, {
  select: (state) => ${entry.demo.present ? "example.present(state, labels)" : "({ ...state, text: labels." + entry.slug + " })"},
})!;

const dispatch: ComponentFn<State> = (message, state) => {
  if (message.id !== "paint") return handle(message, state);
  const { prev, next } = message.payload as { prev: State; next: State };
  return [DomPlugin.update(view.diff(prev, next))];
};
const app = { view, dispatch };

createApp<State>({
  mount: "#app",
  app: paintOnWrite(app),
  plugins: { dom: new DomPlugin(), store: createStorePlugin(example.initial) },
});
`,
  );
  return Array.from(result, ([path, text]) => ({ path, text }));
}

export function codeFor(entry: Entry, index: number, labels: Labels = english) {
  const files = sources(entry, labels);
  const file = files[index] ?? files[0];
  return {
    files: files.slice(0, 3).map(({ path }, i) => ({
      label: path.split("/").pop(),
      index: i,
      selected: String(i === index),
    })),
    related: files
      .slice(3)
      .map(({ path }, i) => ({ path, index: i + 3, active: i + 3 === index })),
    primary: index < 3,
    count: files.length,
    path: file.path,
    tokens: listing(file.path, file.text),
  };
}
