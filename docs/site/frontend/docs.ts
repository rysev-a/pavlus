import "./reference.ts";
import "../../../framework/client/bin/starters/frontend/main.ts";
import {
  createDocumentPlugin,
  documentEffector,
} from "@pavlus/client/plugins/document";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { mountComponent } from "../shared/mount.ts";
import copyButton from "./copy-commands.pavlus";

for (const terminal of document.querySelectorAll("#quick-start .terminal")) {
  const commands = terminal.querySelector("pre code")!.textContent!;
  mountComponent(
    terminal.querySelector(".copy-commands")!,
    { label: "Copy" },
    copyButton,
    ({ id }) => {
      switch (id) {
        case "copy":
          return [documentEffector.copy(commands, "copied", "failed")];
        case "copied":
        case "failed":
          return [
            store.set("label", id === "copied" ? "Copied" : "Copy manually"),
            time.setTimeout("feedback", 2200, "reset"),
          ];
        case "reset":
          return [store.set("label", "Copy")];
        default:
          return [];
      }
    },
    undefined,
    { document: createDocumentPlugin() },
  );
}
