import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { createServer } from "vite";

const site = resolve(import.meta.dirname, "..");
const build = () =>
  execFileSync(process.execPath, [join(site, "scripts/build.ts")], {
    cwd: site,
    stdio: "inherit",
  });
build();

// Reuse the production host's route handling, including the routing exercise.
const server = await createServer({
  root: resolve(site, "../../framework/ui-kit"),
  server: { port: 5198, strictPort: true },
});
const inputs = [
  "frontend",
  "shared",
  "compiler",
  "composition",
  "scripts",
  "static-rust/src",
  "static-rust/Cargo.toml",
  "static-rust/build.rs",
  "examples",
].map((dir) => join(site, dir));
// The Rust walkthrough also embeds source excerpts from both live clients.
for (const path of [
  "framework/docs/frontend-guide.md",
  "framework/client/src/live/mod.ts",
  "applications/wasm-suite/server/src",
  "framework/rust/live",
  "framework/rust/compiler/src",
  "framework/rust/runtime/src",
  "applications/wasm-suite/browser",
  "applications/wasm-suite/views/templates",
  "applications/orbit/server",
])
  inputs.push(resolve(site, "../..", path));
let pending: ReturnType<typeof setTimeout>;
server.watcher.add(inputs);
server.watcher.on("all", (_, file) => {
  if (!inputs.some((path) => file === path || file.startsWith(path + "/")))
    return;
  if (file.endsWith(".html") && !file.startsWith(import.meta.dirname + "/"))
    return;
  clearTimeout(pending);
  pending = setTimeout(() => {
    try {
      build();
      server.ws.send({ type: "full-reload" });
    } catch {
      console.error("Could not build the docs. Edit a source file to retry.");
    }
  }, 120);
});
await server.listen();
console.log("Pavlus docs at " + server.resolvedUrls?.local[0]);
