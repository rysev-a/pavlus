import {
  createHttpServerPlugin,
  createServerApp,
  httpEffector as http,
} from "@pavlus/server";

export async function start(port: number) {
  const listener = createHttpServerPlugin({ host: "127.0.0.1", port });
  const server = createServerApp({
    routes: { "GET /api/hello": "hello" },
    app({ id }) {
      if (id === "hello") return [http.json({ message: "Hello from Pavlus!" })];
      return [];
    },
    plugins: { http: listener },
  });

  const address = await listener.listening();
  return { server, url: `http://127.0.0.1:${address.port}` };
}

if (import.meta.main) {
  const { url } = await start(Number(process.env.PORT ?? 3000));
  console.log(url + "/api/hello");
}
