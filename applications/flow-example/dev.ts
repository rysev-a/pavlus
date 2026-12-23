// Local-only demo. The API owns the database connection. Vite serves both
// the application and the source viewer, and proxies the same GET /projects.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Effect, Message } from "@pavlus/client";
import { createServer } from "vite";
import { startApi } from "./backend/server.ts";

const directory = import.meta.dirname;
const port = 3034;
if (!process.env.DATABASE_URL) {
  execFileSync("docker", ["compose", "up", "-d", "--wait"], {
    cwd: directory,
    stdio: "inherit",
  });
}
const url =
  process.env.DATABASE_URL ??
  "postgres://flow:local_flow@127.0.0.1:54348/flow_example";

// Keep a bounded, request-scoped record. Never include request headers or
// connection settings in the viewer. Remove the entry after collection.
const traces = new Map<
  string,
  { query: Effect; reply?: Message; response?: Effect }
>();
const api = await startApi(url, port, (msg, [effect]) => {
  const id = msg.ctx?.rid;
  if (typeof id !== "string") return;
  if (effect?.plugin === "pg" && effect.type === "query") {
    if (traces.size >= 32) traces.delete(traces.keys().next().value!);
    traces.set(id, { query: effect });
  }
  const trace = traces.get(id);
  if (trace && msg.id === "projects.listed") {
    trace.reply = msg;
    trace.response = effect;
  }
});
const web = await createServer({
  root: directory,
  server: {
    host: "127.0.0.1",
    port: 5194,
    strictPort: true,
    proxy: { "/projects": "http://127.0.0.1:" + port },
  },
  plugins: [
    {
      name: "flow-viewer",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] === "/flow.html") {
            const page = readFileSync(
              resolve(directory, "../../docs/site/modules.html"),
              "utf8",
            );
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(
              page
                .replace(
                  "<!-- live -->",
                  '<script type="module" src="/frontend/scenario.ts"></script>',
                )
                .replace(
                  '<a href="docs.html">← Docs</a>',
                  '<a href="/">← Pavlus</a>',
                ),
            );
            return;
          }
          const id = req.url?.match(/^\/__trace\/([\w-]{12})$/)?.[1];
          if (!id) return next();
          const trace = traces.get(id);
          traces.delete(id);
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.statusCode = trace?.response ? 200 : 404;
          res.end(JSON.stringify(trace ?? {}));
        });
      },
    },
  ],
});
await web.listen();
web.printUrls();
console.log("Live trace: http://127.0.0.1:5194/flow.html");
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.once(sig, async () => {
    await web.close();
    await api.shutdown({ timeoutMs: 3000 });
  });
