import { execFileSync } from "node:child_process";
import { debugOrbit } from "./start.ts";

execFileSync("docker", ["compose", "up", "-d", "--wait"], { stdio: "inherit" });
const app = await debugOrbit(
  "postgres://orbit:orbit_local@127.0.0.1:54351/orbit",
  5201,
);
console.log("Orbit", app.origin);
console.log(
  "Second user in a separate browser profile",
  app.origin + "/demo/2",
);
console.log("Private Pavlus DevTools", app.panel);
process.once("SIGINT", app.close);
process.once("SIGTERM", app.close);
