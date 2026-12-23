import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { pavlus } from "@pavlus/client/vite";
import { WebSocketServer } from "ws";

export async function serve(
  port = 0,
  development = process.env.NODE_ENV !== "production",
) {
  const bundle = await build({
    configFile: false,
    root: import.meta.dirname,
    logLevel: "silent",
    // This loopback-only demo bundles in memory, even during development.
    define: development
      ? { "import.meta.env.DEV": "true", "import.meta.env.PROD": "false" }
      : undefined,
    plugins: [pavlus()],
    publicDir: false,
    build: {
      write: false,
      lib: { entry: "main.ts", name: "Inventory", formats: ["iife"] },
    },
  });
  const assets = new Map([
    [
      "/",
      ["text/html", await readFile(new URL("index.html", import.meta.url))],
    ],
    [
      "/app.js",
      [
        "text/javascript",
        bundle[0].output.find((x) => x.type === "chunk").code,
      ],
    ],
  ]);
  for (const [file, type] of [
    ["panel.html", "text/html"],
    ["panel.js", "text/javascript"],
    ["panel.css", "text/css"],
  ])
    assets.set("/" + file, [
      type,
      await readFile(
        new URL(
          "../../framework/debug-panel/extension/" + file,
          import.meta.url,
        ),
      ),
    ]);
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (path === "/api/products/7") {
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      return res.end(
        JSON.stringify({
          id: 7,
          sku: "CAM-007",
          category: "35 mm film camera",
        }),
      );
    }
    const asset = assets.get(path);
    if (!asset) return res.writeHead(404).end();
    res
      .writeHead(200, {
        "content-type": asset[0] + "; charset=utf-8",
        "cache-control": "no-store",
      })
      .end(asset[1]);
  });
  const sockets = new WebSocketServer({
    server,
    path: "/inventory",
    maxPayload: 2048,
  });
  sockets.on("connection", (client) => {
    let stock = 12,
      subscribed = false;
    client.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg?.topic === "stock") subscribed = msg.type === "subscribe";
      if (subscribed && msg?.type === "restock")
        client.send(JSON.stringify({ topic: "stock", payload: ++stock }));
    });
  });
  await new Promise((ok, fail) =>
    server.once("error", fail).listen(port, "127.0.0.1", ok),
  );
  return {
    url: "http://127.0.0.1:" + server.address().port + "/",
    close() {
      for (const client of sockets.clients) client.terminate();
      sockets.close();
      server.close();
    },
  };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await serve(Number(process.env.PORT ?? 5226));
  console.log("Inventory and live Pavlus DevTools at " + url);
}
