import {
  chmod,
  cp,
  mkdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import { root } from "./workshop-files.ts";

// Stage only the trusted Pavlus runtime and the locked pg dependency tree.
// Node strips TypeScript in workspaces outside node_modules. Keep the same
// layout inside the read-only container, with no npm install or host home.
export async function stageRuntime(runtime: string) {
  // The unprivileged container user must be able to traverse the staging directory.
  await chmod(runtime, 0o755);
  const modules = join(runtime, "node_modules");
  await mkdir(join(modules, "@pavlus"), { recursive: true });
  for (const name of ["client", "core", "server"]) {
    const dir = join("framework", name);
    for (const item of [
      "src",
      "package.json",
      ...(name === "client" ? ["main.ts"] : []),
    ]) {
      await cp(join(root, dir, item), join(runtime, dir, item), {
        recursive: true,
      });
    }
    await symlink("../../" + dir, join(modules, "@pavlus", name));
  }
  const copied = new Set<string>();
  async function dependency(name: string) {
    if (copied.has(name)) return;
    copied.add(name);
    const dir = join(root, "node_modules", name);
    const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    await cp(dir, join(modules, name), { recursive: true });
    for (const dep of Object.keys(pkg.dependencies ?? {}))
      await dependency(dep);
  }
  await dependency("pg");
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: join(root, "framework/client/src/live/mod.ts"),
        formats: ["es"],
      },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!("output" in bundle) || bundle.output.length !== 1)
    throw Error("Expected one Live client bundle");
  await writeFile(join(runtime, "live.js"), bundle.output[0].code);
}
