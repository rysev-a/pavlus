import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { build } from "vite";

await build({
  configFile: false,
  publicDir: false,
  build: {
    target: "es2022",
    minify: true,
    modulePreload: false,
    rollupOptions: {
      input: "server/runtime.ts",
      output: { entryFileNames: "live.js", chunkFileNames: "[name]-[hash].js" },
    },
  },
});
const js = await readFile("dist/live.js");
console.log(
  "Initial Pavlus runtime",
  js.length,
  "bytes,",
  gzipSync(js).length,
  "gzip",
);
