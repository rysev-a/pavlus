import { readFileSync } from "node:fs";
import { bundle } from "./bundle.ts";
import { fragment, asset, render } from "./components.ts";
import { chrome, pre } from "./page.ts";

export async function dragDropPage() {
  const { scripts } = await bundle("examples/drag-drop/main.ts");
  const source = (file: string) =>
    readFileSync(
      new URL("../examples/drag-drop/" + file, import.meta.url),
      "utf8",
    ).trimEnd();
  return chrome({
    title: "Drag and drop · Pavlus Guides",
    description: "Reorder a keyed list with a single wrapper.",
    active: "drag-drop",
    scripts,
    css: asset("guides.css") + asset("drag-drop.css"),
    body: render("drag-drop", {
      wrapper: fragment(
        pre(
          "main.ts",
          'import { withListDrag } from "@pavlus/client";\n\nconst sortable = withListDrag(list, "rows");',
          { lang: "ts" },
        ),
      ),
      template: fragment(
        pre("rows.pavlus", source("rows.pavlus"), { lang: "pavlus" }),
      ),
      example: fragment(pre("main.ts", source("main.ts"), { lang: "ts" })),
    }),
  });
}
