import { renderToString } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { initial, select } from "../frontend/orbit-guide-app.ts";
import { bundle } from "./bundle.ts";
import { asset } from "./components.ts";
import { chrome } from "./page.ts";
import { orbitBook } from "./orbit-book.ts";

export async function orbitGuidePage() {
  const book = await orbitBook();
  const client = await bundle("frontend/orbit-guide.ts");
  const template = compileToView(asset("orbit-guide.pavlus"));
  const body = renderToString(template, select(initial(book)));
  return chrome({
    title: "Build Orbit with Pavlus · Orbit guide · Pavlus",
    active: "orbit-guide",
    description: book[0].lead,
    body: `<div id="orbit-guide">${body}</div><script type="application/json" id="orbit-book">${JSON.stringify(book).replaceAll("<", "\\u003c")}</script>`,
    css: asset("orbit-guide.css"),
    scripts: client.scripts,
  });
}
