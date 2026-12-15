import { mountProjects } from "./mount.ts";

// The trace collector runs alongside the local API in dev.ts.
if (!import.meta.env.DEV)
  document.querySelector('a[href="/flow.html"]')?.remove();

const status = document.querySelector("output")!;
mountProjects(document.querySelector("#app")!, (message) => {
  if (message.id === "load") status.textContent = "Loading…";
  if (message.id === "loaded") status.textContent = "200 OK";
  if (message.id === "failed") status.textContent = "Request failed";
});
