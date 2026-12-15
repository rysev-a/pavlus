import type { Effect } from "@pavlus/client";
import { callTrace } from "../../../docs/site/scripts/call-trace.ts";
import { mountProjects } from "./mount.ts";

// Each walkthrough starts from a fresh mount. Run the same template, event
// listener and plugins as the standalone page, and record their actual effects.
function capture(host: Element) {
  return new Promise<ReturnType<typeof callTrace>>((resolve, reject) => {
    let request: Effect, change: Effect, rid: string | null;
    const instance = mountProjects(
      host,
      (msg, [effect]) => {
        if (msg.id === "load") request = effect;
        if (msg.id === "loaded") change = effect;
        if (msg.id === "failed") reject(new Error("GET /projects failed"));
        if (msg.id === "paint" && change) {
          const patches = effect.patches;
          void fetch("/__trace/" + rid)
            .then(async (res) => {
              if (!res.ok) throw new Error("Trace unavailable");
              const { query, reply, response } = await res.json();
              return callTrace({
                query,
                reply,
                response,
                ctx: query.ctx,
                http: { method: "GET", path: request.url },
                request,
                change,
                patches,
                rows: response.json.projects,
              } as Parameters<typeof callTrace>[0]);
            })
            .then(resolve, reject);
        }
      },
      async (url, options) => {
        const result = await fetch(url, options);
        rid = result.headers.get("x-request-id");
        return result;
      },
    );
    const load = host.querySelector("button")!;
    load.click();
    host.addEventListener("dispose", () => instance.dispose(), { once: true });
  });
}

const host = document.querySelector("#liveProjects")!;
Object.assign(window, {
  runProjects: () => {
    host.dispatchEvent(new Event("dispose"));
    host.replaceChildren();
    return capture(host);
  },
});
document.dispatchEvent(new Event("flow:ready"));
