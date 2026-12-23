import {
  createHttpServerPlugin,
  createServerApp,
  httpEffector as http,
} from "@pavlus/server";

export async function startCatalog(port = 3030) {
  const listener = createHttpServerPlugin({ host: "127.0.0.1", port });
  const server = createServerApp({
    routes: { "GET /books.json": "books.list" },
    app({ id }) {
      if (id !== "books.list") return [];
      return [
        http.json(
          {
            voyage: { title: "The Odyssey", author: "Homer", read: false },
          },
          200,
        ),
      ];
    },
    plugins: { http: listener },
  });
  const address = await listener.listening();
  return { server, url: `http://127.0.0.1:${address.port}/books.json` };
}

if (import.meta.main) console.log((await startCatalog()).url);
