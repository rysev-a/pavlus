import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const cwd = "../site/static-rust";
execFileSync(
  "cargo",
  [
    "build",
    "--locked",
    "--lib",
    "--profile",
    "snapshot",
    "--features",
    "plugin",
    "--target",
    "wasm32-unknown-unknown",
    "--target-dir",
    "target",
  ],
  { cwd, stderr: "inherit" },
);
export const bytes = readFileSync(
  cwd + "/target/wasm32-unknown-unknown/snapshot/cache_guide.wasm",
);
