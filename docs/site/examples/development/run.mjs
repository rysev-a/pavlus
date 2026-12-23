// Run from the checkout with node docs/site/examples/development/run.mjs
import { readFileSync } from "node:fs";
import { compileToView } from "@pavlus/client/compiler";
import { JSDOM } from "jsdom";
import { startCounter } from "./start.ts";

const source = readFileSync(new URL("counter.pavlus", import.meta.url), "utf8");
const view = compileToView(source);
const { window } = new JSDOM("<main></main>");
const root = window.document.querySelector("main");
const app = startCounter(root, view, (message, effects) => {
  const names = effects.map((effect) => effect.plugin + "." + effect.type);
  console.log(message.id, names);
});

app.dispatch({ id: "increment" });
app.dispatch({ id: "report" });
app.dispatch({ id: "reset" });
app.dispatch({ id: "reset" });
app.dispose();
window.close();
