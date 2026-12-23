import { mountPanel } from "../../../framework/debug-panel/application/mount.ts";
import { importTrace } from "../../../framework/debug-panel/application/recording.ts";
import inventory from "../devtools/inventory.json?raw";
import orbit from "../devtools/orbit.json?raw";

// Keep the preview usable from file:// and the recordings out of the extension.
const panel = mountPanel();
const params = new URLSearchParams(location.search);
const example = params.get("trace");
const view = params.get("view");
if (example === "inventory" || example === "orbit") {
  const payload = importTrace(example === "inventory" ? inventory : orbit);
  panel.dispatch({ id: "imported", payload });
  panel.dispatch({ id: "tab", payload: "causality" });
} else if (
  view &&
  ["flow", "console", "application", "store", "travel", "causality"].includes(
    view,
  )
) {
  panel.dispatch({ id: "tab", payload: view });
}
