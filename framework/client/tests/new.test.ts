import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, afterEach, expect, test } from "vitest";

const cli = join(import.meta.dirname, "../bin/pavlus.mjs");
let cwd: string;
beforeEach(() => {
  // Resolve the checkout's node_modules without a network install.
  cwd = mkdtempSync(join(import.meta.dirname, ".starter-"));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

function generate(...args: string[]) {
  return spawnSync(process.execPath, [cli, "new", ...args], {
    cwd,
    encoding: "utf8",
  });
}

test.each(["frontend", "backend", "fullstack"])(
  "build and run the generated %s tests",
  (type) => {
    const result = generate("my-app", "--" + type, "--skip-install");
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("npm install");
    const dir = join(cwd, "my-app");
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(pkg.name).toBe("my-app");
    expect(existsSync(join(dir, "node_modules"))).toBe(false);
    expect(existsSync(join(dir, "frontend/main.ts"))).toBe(type !== "backend");
    expect(existsSync(join(dir, "backend/main.ts"))).toBe(type !== "frontend");
    expect("@pavlus/server" in pkg.dependencies).toBe(type !== "frontend");
    if (type !== "backend") {
      const file = type === "frontend" ? "counter" : "hello";
      expect(existsSync(join(dir, "frontend", file + ".d.pavlus.ts"))).toBe(
        true,
      );
    }
    for (const command of ["test", "build"]) {
      const run = spawnSync("npm", ["run", command], {
        cwd: dir,
        encoding: "utf8",
        shell: process.platform === "win32",
      });
      expect(run.status, run.stdout + run.stderr).toBe(0);
    }
  },
  30000,
);

test("resolves package links from the physical destination, even across a symlink", () => {
  const nested = join(cwd, "deep", "projects");
  mkdirSync(nested, { recursive: true });
  symlinkSync(nested, join(cwd, "alias"), "junction");
  const result = generate(
    "api",
    "--type=backend",
    "--directory",
    "alias/demo app",
    "--skip-install",
  );
  expect(result.status, result.stderr).toBe(0);
  const dir = join(nested, "demo app");
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  for (const [name, folder] of Object.entries({
    core: "core",
    client: "client",
    server: "server",
    paths: "paths",
    devtools: "debug-panel/engine",
  })) {
    const spec = pkg.dependencies["@pavlus/" + name];
    expect(spec).toMatch(/^file:/);
    expect(realpathSync(resolve(dir, spec.slice(5)))).toBe(
      realpathSync(join(import.meta.dirname, "../..", folder)),
    );
  }
});

test("supports help, non-interactive defaults and a file preview with no side effects", () => {
  expect(generate("--help").stdout).toContain("--fullstack");
  const preview = generate("--defaults", "--dry-run");
  expect(preview.status).toBe(0);
  expect(preview.stdout).toContain("my-app");
  expect(preview.stdout).toContain("frontend/counter.d.pavlus.ts");
  expect(readdirSync(cwd)).toEqual([]);
  expect(generate("book", "--skip-install").status).toBe(0);
  expect(existsSync(join(cwd, "book/frontend/counter.pavlus"))).toBe(true);
});

test.each([
  ["../escape"],
  ["Bad name"],
  ["app", "other"],
  ["app", "--frontend", "--backend"],
  ["app", "--type", "frontend", "--fullstack"],
  ["app", "--type=invalid"],
  ["app", "--bad-option"],
])("rejects invalid arguments %s before writing files", (...args) => {
  expect(generate(...args, "--skip-install").status).toBe(1);
  expect(readdirSync(cwd)).toEqual([]);
});

test("refuses an existing directory and leaves its contents intact", () => {
  mkdirSync(join(cwd, "app"));
  const file = join(cwd, "app/package.json");
  writeFileSync(file, "existing");
  const attempt = generate("app", "--skip-install");
  expect(attempt.status).toBe(1);
  expect(attempt.stderr).toContain("already exists");
  expect(readFileSync(file, "utf8")).toBe("existing");
  expect(readdirSync(join(cwd, "app"))).toEqual(["package.json"]);
});

test("keeps the project and prints a retry command if npm cannot start", () => {
  const result = spawnSync(
    process.execPath,
    [cli, "new", "demo", "--backend"],
    {
      cwd,
      encoding: "utf8",
      env: { ...process.env, PATH: cwd },
    },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("npm install failed");
  expect(result.stderr).toMatch(/cd demo\s+npm install/);
  expect(existsSync(join(cwd, "demo/backend/main.ts"))).toBe(true);
});
