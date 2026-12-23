import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Effect, Message } from "@pavlus/core";
import type { StepListener } from "@pavlus/devtools";
import {
  createHttpServerPlugin,
  createServerApp,
  type ServerPlugin,
  createWsServerPlugin,
  httpEffector as http,
} from "@pavlus/server";
import { connect, type Query } from "./database.ts";
import { iconCSS } from "./icons.ts";
import { livePlugin, type LiveTrace } from "./live.ts";
import { audio } from "./music.ts";

interface DevelopmentTrace extends LiveTrace {
  onStep: StepListener;
  plugin(name: string, plugin: ServerPlugin): ServerPlugin;
  query(run: Query): Query;
}

export async function start(url: string, port = 0, debug?: DevelopmentTrace) {
  if (debug && process.env.NODE_ENV !== "development")
    throw Error("Orbit tracing is development only");
  const dist = debug ? "dist/debug/" : "dist/";
  const assets = new Map<string, Effect>();
  const zipped = new Map<string, Effect>();
  const root = new URL("../", import.meta.url);
  const add = (path: string, body: Buffer | string, mime: string) => {
    const headers = {
      "content-type": mime,
      "cache-control": "no-cache",
      vary: "Accept-Encoding",
    };
    assets.set(path, http.respond({ body, headers }));
    zipped.set(
      path,
      http.respond({
        body: gzipSync(body),
        headers: { ...headers, "content-encoding": "gzip" },
      }),
    );
  };
  for (const name of await readdir(new URL(dist, root)))
    if (name.endsWith(".js"))
      add(
        "/" + name,
        await readFile(new URL(dist + name, root)),
        "text/javascript",
      );
  add(
    "/mark.svg",
    await readFile(new URL("public/mark.svg", root)),
    "image/svg+xml",
  );
  add(
    "/orbit.css",
    iconCSS + (await readFile(new URL("public/orbit.css", root), "utf8")),
    "text/css",
  );
  for (const name of await readdir(new URL("public/media/", root)))
    if (name.endsWith(".jpg")) {
      assets.set(
        "/media/" + name,
        http.file(fileURLToPath(new URL("public/media/" + name, root)), {
          contentType: "image/jpeg",
        }),
      );
    }
  const database = await connect(url);
  const socket = createHttpServerPlugin({
    host: "127.0.0.1",
    port,
    limits: { bodyBytes: 4 * 1024 * 1024 },
  });
  const ws = createWsServerPlugin({
    http: socket,
    path: "/live",
    maxPayload: 16384,
    maxConnections: 128,
    verify(req) {
      return (
        req.headers.origin === "http://" + req.headers.host &&
        /^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? "")
      );
    },
  });
  function app(m: Message): Effect[] {
    if (m.id === "network.restart")
      return ws
        .connections()
        .map((connId) => ({ plugin: "ws", type: "close", code: 1012, connId }));
    if (m.id === "live.response") return [m.payload as Effect];
    if (m.id === "http.request") {
      const { method, path } = m.payload as { method: string; path: string };
      if (
        (method === "POST" && path === "/upload") ||
        (method === "GET" && /^\/media\/file-[\da-f]{32}\.jpg$/.test(path))
      )
        return [
          {
            plugin: "live",
            type: "visit",
            message: m,
            replyTo: "live.response",
          },
        ];
      if (method !== "GET" && method !== "HEAD")
        return [http.text("Method not allowed", 405)];
      const asset = assets.get(path);
      if (asset) {
        const accept =
          (m.payload as { headers: Record<string, string> }).headers[
            "accept-encoding"
          ] ?? "";
        return [/\bgzip\b/.test(accept) ? (zipped.get(path) ?? asset) : asset];
      }
      const track = /^\/audio\/(\d+)\.wav$/.exec(path);
      if (track) {
        const body = audio(Number(track[1]));
        if (body)
          return [
            http.respond({
              body,
              headers: {
                "content-type": "audio/wav",
                "cache-control": "private,max-age=3600",
              },
            }),
          ];
      }
      if (path.includes(".")) return [http.text("Missing asset", 404)];
      if (/^\/demo\/(?:[1-9]|1[0-2])$/.test(path))
        return [
          http.respond({
            redirect: "/",
            cookies: { orbit: { value: path.slice(6), sameSite: "Strict" } },
          }),
        ];
      return [
        { plugin: "live", type: "visit", message: m, replyTo: "live.response" },
      ];
    }
    if (["ws.open", "ws.message", "ws.close"].includes(m.id))
      return [{ plugin: "live", type: "receive", message: m }];
    return [];
  }
  const query = debug ? debug.query(database.query) : database.query;
  const live = livePlugin(query, debug);
  const server = createServerApp({
    app,
    onStep: debug?.onStep,
    plugins: {
      http: socket,
      ws: debug ? debug.plugin("ws", ws) : ws,
      live: debug ? debug.plugin("live", live) : live,
    },
  });
  const address = await socket.listening();
  return {
    origin: "http://127.0.0.1:" + address.port,
    reconnect: () => server.dispatch({ id: "network.restart" }),
    close: async () => {
      await server.shutdown({ timeoutMs: 3500 });
      await database.close();
    },
  };
}
