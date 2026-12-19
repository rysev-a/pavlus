import { build } from "vite";
import { createFullstackTrace } from "../../../framework/debug-panel/fullstack/server.ts";
import { servePanel } from "../../../framework/debug-panel/fullstack/panel.ts";
import { start } from "../server/server.ts";

export async function debugOrbit(url: string, port = 0) {
  const trace = createFullstackTrace("Orbit · Full stack", [
    "people",
    "posts",
    "reactions",
    "replies",
    "letters",
    "clubs",
    "members",
    "outings",
    "guests",
    "friends",
    "seen",
    "favorites",
    "uploads",
  ]);
  await build({
    configFile: false,
    publicDir: false,
    build: {
      outDir: "dist/debug",
      target: "es2022",
      modulePreload: false,
      rollupOptions: {
        input: "debug/runtime.ts",
        output: {
          entryFileNames: "live.js",
          chunkFileNames: "[name]-[hash].js",
        },
      },
    },
  });
  const panel = await servePanel(trace);
  try {
    const app = await start(url, port, trace);
    return {
      origin: app.origin,
      trace,
      panel: panel.url,
      close: async () => {
        panel.close();
        await app.close();
      },
    };
  } catch (error) {
    panel.close();
    throw error;
  }
}
