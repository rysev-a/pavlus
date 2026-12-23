import { join } from "node:path";
import { pavlus, type HandlerAccess } from "@pavlus/client/vite";
import { build } from "vite";

// Each generated page is portable. No dev server, remote assets or
// network imports are required to run the compiled examples.
export async function bundle(
  entry: string,
  onAnalysis?: (file: string, handlers: HandlerAccess[]) => void,
) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    plugins: [pavlus({ applications: onAnalysis && { onAnalysis } })],
    build: {
      write: false,
      lib: {
        entry: join(import.meta.dirname, "..", entry),
        formats: ["iife"],
        name: "PavlusDocs",
      },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!("output" in output)) throw Error("Missing bundle for " + entry);
  let css = "",
    scripts = "",
    js = "";
  for (const file of output.output) {
    if (file.type === "chunk") {
      js += file.code;
      scripts +=
        "<script>" +
        file.code.replace(/<\/script/gi, "<\\/script") +
        "</script>";
    } else if (file.fileName.endsWith(".css")) css += file.source;
  }
  return { css, scripts, js };
}
