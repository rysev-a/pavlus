import { execFileSync } from "node:child_process";
import { start } from "./server.ts";

execFileSync("docker", ["compose", "up", "-d", "--wait"], {
  stdio: "inherit",
  cwd: new URL("../", import.meta.url),
});
const app = await start(
  "postgres://orbit:orbit_local@127.0.0.1:54351/orbit",
  5201,
);
console.log("Orbit running at", app.origin);
process.once("SIGINT", app.close);
process.once("SIGTERM", app.close);
