import { createServerApp } from "@pavlus/server";
import { app } from "./site.mjs";

// Vite owns the socket, HMR, workshop and static assets. Keep request
// objects in the adapter so the application only sees serializable data.
export function host(vite, base, render) {
  let sequence = 0;
  const pending = new Map();
  const server = createServerApp({
    app,
    plugins: {
      site: {
        handle({ id, type, target }) {
          const { response, next, url } = pending.get(id);
          pending.delete(id);
          if (type === "pass") return next();
          if (type === "redirect") {
            response.writeHead(308, {
              Location:
                base + target.redirect + url.slice(url.split("?")[0].length) +
                (target.hash ?? ""),
            });
            return response.end();
          }
          render(target, url)
            .then(({ html, json, status = 200 }) => {
              if (json !== undefined) {
                response.writeHead(status, {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "no-cache",
                });
                return response.end(json);
              }
              response.writeHead(status, {
                "Content-Type": "text/html; charset=utf-8",
                "Content-Language": target.lang,
                "Cache-Control": "no-cache",
              });
              response.end(html);
            })
            .catch(next);
        },
      },
    },
  });
  vite.httpServer?.once("close", () => void server.shutdown());
  return (req, response, next) => {
    const url = req.url ?? "/";
    if (!url.startsWith(base) || !["GET", "HEAD"].includes(req.method))
      return next();
    const id = ++sequence;
    pending.set(id, { response, next, url });
    server.dispatch({
      id: "page.request",
      payload: {
        id,
        method: req.method,
        path: url.split("?")[0].slice(base.length),
      },
    });
  };
}
