import { bundle } from "./bundle.ts";
import { renderToString } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { initial, select } from "../frontend/workshop-app.ts";
import { asset } from "./components.ts";
import { chrome } from "./page.ts";
import { templates } from "./workshop-files.ts";

export async function workshopPage() {
  const client = await bundle("frontend/workshop.ts");
  const template = compileToView(asset("workshop.pavlus"));
  const html = renderToString(template, select(initial(templates)));
  return chrome({
    title: "Create a user with Orbit · Pavlus workshop",
    description:
      "Create the frontend and backend files, launch a Pavlus server and follow a real form submission into PostgreSQL and back.",
    active: "workshop",
    body:
      '<div id="workshop-demo">' +
      html +
      "</div>" +
      '<script id="starter" type="application/json">' +
      JSON.stringify(templates).replaceAll("<", "\\u003c") +
      "</script>",
    css: asset("workshop.css"),
    scripts: client.scripts,
  });
}
