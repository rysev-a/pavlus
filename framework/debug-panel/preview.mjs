import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const types = new Map([
  ["/panel.html", "text/html"],
  ["/panel.js", "text/javascript"],
  ["/panel.css", "text/css"],
]);
const server = createServer(async (req, res) => {
  const path = req.url === "/" ? "/panel.html" : req.url;
  if (!types.has(path)) return res.writeHead(404).end();
  try {
    const body = await readFile(new URL("./extension" + path, import.meta.url));
    res
      .writeHead(200, {
        "Content-Type": types.get(path) + "; charset=utf-8",
        "Cache-Control": "no-store",
      })
      .end(body);
  } catch {
    res.writeHead(500).end("Run npm run debug:build first.");
  }
});
server.listen(Number(process.env.PORT ?? 5218), "127.0.0.1", () => {
  console.log(
    "Pavlus DevTools example at http://127.0.0.1:" +
      server.address().port +
      "/panel.html",
  );
});
