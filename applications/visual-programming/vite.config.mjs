// @ts-check
import { fileURLToPath } from "node:url";
import { pavlus } from "@pavlus/client/vite";

// The framework packages are linked above the applications (npm workspaces).
const root = fileURLToPath(new URL("../..", import.meta.url));

export default {
  // Compiles *.pavlus templates into pure render/diff functions.
  plugins: [pavlus()],
  server: {
    port: 5191,
    fs: { allow: [root] },
  },
  preview: { port: 5191 },
  test: {
    include: ["tests/**/*.test.ts"],
  },
};
