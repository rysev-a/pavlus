// @ts-check
import { fileURLToPath } from "node:url";
import { pavlus } from "@pavlus/client/vite";
const CONTROL = new Set(["24", "28", "32", "36", "40"]);
export const scaleCss = (css) =>
  css
    .replace(
      /font-size:\s*(\d+(?:\.\d+)?)px/g,
      (_m, n) => `font-size: calc(${n}px * var(--k-text, 1))`,
    )
    .replace(
      /(?<![\w-])((?:min-)?(?:height|width)):\s*(\d+)px/g,
      (m, prop, n) =>
        CONTROL.has(n) ? `${prop}: calc(${n}px * var(--k-ui, 1))` : m,
    );

const root = fileURLToPath(new URL("../..", import.meta.url));
const API = process.env.API_URL ?? "http://127.0.0.1:3030";

/** Apply the editor's control and text scale to its stylesheets. */
const scaleSizes = () => ({
  name: "diagram-programming:scale-sizes",
  enforce: /** @type {const} */ ("pre"),
  /** @param {string} code @param {string} id */
  transform(code, id) {
    const file = id.split("?")[0];
    if (!/editor\/(kit|templates\/[^/]+\/[^/]+)\.css$/.test(file)) return null;
    return { code: scaleCss(code), map: null };
  },
});

/** every unknown path serves index.html: deep links (/projects/3/flow) work in dev */
const spaFallback = () => ({
  name: "diagram-programming:spa-fallback",
  /** @param {import("vite").ViteDevServer} server */
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const url = req.url ?? "";
      if (
        req.method === "GET" &&
        req.headers.accept?.includes("text/html") &&
        !url.startsWith("/api") &&
        !url.startsWith("/@") &&
        !url.includes(".")
      )
        req.url = "/index.html";
      next();
    });
  },
});

const proxy = {
  "/api": {
    target: API,
    rewrite: (/** @type {string} */ p) => p.replace(/^\/api/, ""),
  },
};

export default {
  // Compiles *.pavlus templates into pure render/diff functions.
  plugins: [scaleSizes(), pavlus(), spaFallback()],
  server: {
    port: 5190,
    fs: { allow: [root] },
    proxy,
  },
  preview: { port: 5190, proxy },
  test: {
    include: ["tests/**/*.test.ts", "editor/tests/**/*.test.ts"],
    // the API tests share one database: one file at a time
    fileParallelism: false,
  },
};
