// Run from the repository with npm run debug:package. ZIP roots must contain manifest.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const dir = import.meta.dirname;
const root = resolve(dir, "../..");
const out = join(root, "output/devtools");
mkdirSync(out, { recursive: true });
const checksums = [];
function pack(name, cwd, files) {
  const file = "pavlus-devtools-" + name + ".zip";
  const path = join(out, file);
  rmSync(path, { force: true });
  execFileSync("zip", ["-Xq", path, ...files], { cwd });
  execFileSync("unzip", ["-tq", path]);
  checksums.push(
    createHash("sha256").update(readFileSync(path)).digest("hex") + "  " + file,
  );
  console.log(path);
}

for (const [browser, folder] of [
  ["chrome", "extension"],
  ["firefox", "extension-firefox"],
]) {
  const cwd = join(dir, folder);
  const manifest = JSON.parse(readFileSync(join(cwd, "manifest.json"), "utf8"));
  pack(browser, cwd, [
    "manifest.json",
    ...Object.values(manifest.icons),
    "background.js",
    "content.js",
    "devtools.html",
    "devtools.js",
    "panel.css",
    "panel.html",
    "panel.js",
  ]);
}

// Include every workspace manifest for npm ci. Only the client, core and kit styles
// participate in the browser bundle. Leave example databases and personal files out.
const { workspaces } = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);
const paths = [
  "LICENSE",
  "package.json",
  "package-lock.json",
  ...workspaces.map((w) => w + "/package.json"),
  "applications/causality-example",
  "framework/debug-panel",
  "framework/client",
  "framework/core",
  "framework/ui-kit/src/styles.css",
];
const source = execFileSync("git", ["ls-files", "-z", "--", ...paths], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);
if (!source.includes("framework/debug-panel/build.mjs"))
  throw new Error("Stage the panel source before packaging");
pack("source", root, source);
writeFileSync(join(out, "SHA256SUMS"), checksums.join("\n") + "\n");
