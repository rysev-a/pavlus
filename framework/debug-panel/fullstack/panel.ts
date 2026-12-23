import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { developmentOnly, type Collector } from "./collector.ts";

// A separate loopback origin is the only reader. The developer's capability
// stays in the URL fragment and is never part of an Orbit request.
export async function servePanel(
  trace: Pick<Collector, "hello" | "subscribe">,
) {
  developmentOnly();
  const token = randomBytes(24).toString("base64url");
  const files = new Map<string, [string, Buffer | string]>();
  for (const [file, mime] of Object.entries({
    "panel.html": "text/html",
    "panel.css": "text/css",
    "panel.js": "text/javascript",
  }))
    files.set("/" + file, [
      mime,
      await readFile(new URL("../extension/" + file, import.meta.url)),
    ]);
  files.set("/bridge.js", [
    "text/javascript",
    await readFile(new URL("bridge.js", import.meta.url)),
  ]);
  files.set("/", [
    "text/html",
    `<!doctype html><meta charset="utf-8">
  <title>Pavlus DevTools · Full stack</title><link rel="icon" href="data:,">
  <style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style>
  <script defer src="/bridge.js"></script><iframe title="Pavlus DevTools" src="/panel.html?embed"></iframe>`,
  ]);
  let host: string;
  const server = createServer((req, res) => {
    res.setHeader("cache-control", "no-store");
    res.setHeader(
      "content-security-policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'",
    );
    if (req.headers.host !== host || req.method !== "GET")
      return res.writeHead(403).end();
    const path = req.url?.split("?")[0] ?? "";
    if (path === "/trace") {
      if (req.headers.authorization !== "Bearer " + token)
        return res.writeHead(403).end();
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.write(JSON.stringify(trace.hello()) + "\n");
      const remove = trace.subscribe((batch) => {
        if (res.writableLength > 1024 * 1024) return res.destroy();
        res.write(JSON.stringify(batch) + "\n");
      });
      res.once("close", remove);
      return;
    }
    const asset = files.get(path);
    if (!asset) return res.writeHead(404).end();
    res
      .writeHead(200, { "content-type": asset[0] + "; charset=utf-8" })
      .end(asset[1]);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No debug port");
  host = "127.0.0.1:" + address.port;
  return {
    url: "http://" + host + "/#" + token,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
