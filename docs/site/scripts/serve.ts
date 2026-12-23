import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { workshop } from "./workshop-server.ts";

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
  server: {
    port: Number(process.env.PORT ?? 5198),
    strictPort: true,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/output/orbit-workshop*/**",
      ],
    },
  },
  plugins: [
    {
      name: "orbit-workshop",
      configureServer(vite) {
        const lab = workshop();
        vite.middlewares.use("/__orbit", lab.handle);
        vite.httpServer?.once("close", lab.detach);
      },
    },
  ],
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
  "package.json",
  "framework/core/src",
  "framework/core/examples",
  "framework/debug-panel/extension/manifest.json",
  "framework/debug-panel/README.md",
  "framework/debug-panel/application",
  "docs/site/devtools/inventory.json",
  "docs/site/devtools/orbit.json",
  "framework/client/src/plugins",
  "framework/client/bin/starters/frontend",
  "docs/benchmarks/results.json",
  "docs/benchmarks/snapshots.json",
  "docs/benchmarks/dashboard.json",
  "docs/benchmarks/dashboard",
  "applications/flow-example/backend",
  "framework/client/src/live/mod.ts",
  "applications/wasm-suite/server/src",
  "framework/rust/live",
  "framework/rust/compiler/src",
  "framework/rust/runtime/src",
  "applications/wasm-suite/browser",
  "applications/wasm-suite/views/templates",
  "applications/orbit/debug/runtime.ts",
  "applications/orbit/server",
  "applications/orbit/views",
  "applications/orbit/tests",
  "applications/orbit/compose.yaml",
  "framework/client/src/live/patch.ts",
])
  inputs.push(resolve(site, "../..", path));
let pending: ReturnType<typeof setTimeout>;
server.watcher.add(inputs);
server.watcher.on("all", (_, file) => {
  if (!inputs.some((path) => file === path || file.startsWith(path + "/")))
    return;
  if (file.endsWith(".html") && !file.endsWith("/layers/table.html") && !file.includes("/routed/templates/") && !file.startsWith(import.meta.dirname + "/"))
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
