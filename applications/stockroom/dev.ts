import { execFileSync } from "node:child_process";
import { createServer } from "vite";
import { startApi } from "./backend/server.ts";

execFileSync("docker", ["compose", "up", "-d", "--wait"], {
  stdio: "inherit",
  cwd: import.meta.dirname,
});
process.env.NODE_ENV ??= "development";
const api = await startApi(
  "postgres://stockroom:stockroom_local@127.0.0.1:54349/stockroom",
  process.env.NODE_ENV === "development",
);
try {
  const web = await createServer({
    root: import.meta.dirname,
    server: {
      host: "127.0.0.1",
      port: 5199,
      strictPort: true,
      proxy: { "/api": api.origin },
    },
  });
  await web.listen();
  web.printUrls();
  const close = async () => {
    await web.close();
    await api.close();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
} catch (error) {
  await api.close();
  throw error;
}
