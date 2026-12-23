import { pavlus } from "@pavlus/client/vite";
import { build, defineConfig } from "vite";
import { join } from "node:path";

export default defineConfig({
  plugins: [
    pavlus(),
    {
      name: "studio-standalone",
      resolveId(id) {
        if (id === "virtual:player") return "\0" + id;
      },
      async load(id) {
        if (id !== "\0virtual:player") return;
        const bundle = await build({
          configFile: false,
          plugins: [pavlus()],
          publicDir: false,
          logLevel: "error",
          build: {
            write: false,
            lib: {
              entry: join(import.meta.dirname, "player/standalone.ts"),
              formats: ["iife"],
              name: "PavlusDemo",
            },
          },
        });
        const result = Array.isArray(bundle) ? bundle[0] : bundle;
        if (!("output" in result)) throw Error("Missing player bundle");
        const chunk = result.output.find(
          (item) => item.type === "chunk" && item.isEntry,
        );
        if (!chunk || chunk.type !== "chunk")
          throw Error("Missing player entry");
        for (const file of chunk.moduleIds) {
          if (file.startsWith("/")) this.addWatchFile(file.split("?")[0]);
        }
        return "export default " + JSON.stringify(chunk.code);
      },
    },
  ],
});
