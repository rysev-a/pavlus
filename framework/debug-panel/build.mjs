import icons from "./application/icons.mjs";
import { build } from "vite";
import { pavlus } from "@pavlus/client/vite";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL(".", import.meta.url));
await build({
  configFile: false,
  root: dir,
  plugins: [pavlus()],
  publicDir: false,
  build: {
    emptyOutDir: false,
    outDir: "extension",
    lib: {
      entry: "application/main.ts",
      name: "PavlusDevtools",
      formats: ["iife"],
      fileName: () => "panel.js",
    },
  },
});
const kit = readFileSync(dir + "../ui-kit/src/styles.css", "utf8");
const tokens = kit.slice(0, kit.indexOf("/* ==== 2."));
const buttons = kit.slice(kit.indexOf("/* ==== 3."), kit.indexOf("/* ==== 4."));
const css = readFileSync(dir + "application/panel.css", "utf8");
writeFileSync(dir + "extension/panel.css", tokens + buttons + css + icons);
await import("./sync-firefox.mjs");
