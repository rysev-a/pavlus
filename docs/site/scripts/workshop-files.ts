import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const root = resolve(import.meta.dirname, "../../..");
export const example = resolve(root, "docs/site/examples/orbit-user");
export const files = [
  "frontend/form.pavlus",
  "frontend/client.js",
  "frontend/users.pavlus",
  "frontend/index.html",
  "backend/users.ts",
  "backend/schema.sql",
  "backend/server.ts",
];
export const templates: Record<string, string> = Object.fromEntries(
  files.map((file) => [file, readFileSync(resolve(example, file), "utf8")]),
);
