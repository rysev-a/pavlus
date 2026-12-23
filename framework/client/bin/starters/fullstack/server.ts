import { join } from "node:path";
import {
  createHttpServerPlugin,
  createPagesPlugin,
  createServerApp,
  httpEffector as http,
  PagesAPI,
} from "@pavlus/server";

export async function start(port: number, dev = false) {
  const listener = createHttpServerPlugin({ host: "127.0.0.1", port });
  const pages = createPagesPlugin({
    root: join(import.meta.dirname, "../frontend"),
    mode: dev ? "dev" : "dist",
    hmrPort: Number(
      process.env.HMR_PORT ?? (port && port < 65535 ? port + 1 : 3001),
    ),
  });
  const site = new PagesAPI();
  const server = createServerApp({
    routes: {
      "GET /api/hello": "hello",
      "GET /": "pages.show",
      "GET /*": "pages.show",
    },
    app(message) {
      switch (message.id) {
        case "hello":
          return [http.json({ message: "Hello from Pavlus!" })];
        case "pages.show":
        case "pages.served":
        case "pages.failed":
          return site[message.id](message);
        default:
          return [];
      }
    },
    plugins: { http: listener, pages },
  });

  const [address] = await Promise.all([listener.listening(), pages.ready()]);
  return { server, url: `http://127.0.0.1:${address.port}` };
}

if (import.meta.main) {
  const { url } = await start(
    Number(process.env.PORT ?? 3000),
    process.argv.includes("--dev"),
  );
  console.log(url);
}
