import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { toHtml } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { build } from "vite";

process.chdir(import.meta.dirname);
mkdirSync("dist", { recursive: true });
const read = (file) => readFileSync(file, "utf8");
const write = (file, data) => writeFileSync("dist/" + file, data);
const compile = (name) => compileToView(read("web/" + name + ".pavlus"));

// Specialize the two fixed templates at build time. Each dynamic field is
// a single text slot. Keep compiler-generated click bindings and anchor IDs.
const counter = compile("counter");
const model = { count: "__COUNT__" };
const html = toHtml(counter.render(model), { live: true });
const patches = counter.diff({ count: 0 }, model);
assert.equal(patches.length, 1);
assert.equal(patches[0].op, "text");
assert.equal(patches[0].text, model.count);
const trace = toHtml(compile("preview").render({ call: "__CALL__", effects: "__EFFECTS__" }));
write("preview.html", trace);
execFileSync("rustc", [
  "--edition=2024", "--target=wasm32-unknown-unknown", "--crate-type=cdylib",
  "-Copt-level=z", "-Clto", "-Cpanic=abort", "-Cstrip=symbols",
  "web/preview.rs", "-o", "dist/preview.wasm",
]);
const wasm = readFileSync("dist/preview.wasm");
const hash = createHash("sha256").update(wasm).digest();
await build({
  configFile: false,
  define: { PREVIEW_DIGEST: JSON.stringify(Array.from(hash).join()) },
  build: {
    target: "es2022",
    modulePreload: false,
    emptyOutDir: false,
    rollupOptions: {
      input: "web/live.js",
      output: { entryFileNames: "live.js", chunkFileNames: "[name].js" },
    },
  },
});
write("count.id", patches[0].id);
write("index.html", `<!doctype html>
<html lang="en" data-version="__COUNT__">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shared counter · Pavlus Rust lab</title>
<link rel="icon" href="data:,">
<style>${read("web/style.css")}</style>
<body>${html}<script type="module" src="/live.js"></script></body>
</html>`);
console.log("Initial JS (gzip)", gzipSync(read("dist/live.js")).length, "bytes");
console.log("Optional Wasm (binary)", wasm.length, "bytes");
