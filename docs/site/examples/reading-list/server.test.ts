import { expect, test } from "vitest";
import { startCatalog } from "./server.ts";

test("the reading list can load a book from the Node.js guide", async () => {
  const { server, url } = await startCatalog(0);
  try {
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      voyage: { title: "The Odyssey", author: "Homer", read: false },
    });
    expect((await fetch(new URL("/missing", url))).status).toBe(404);
  } finally {
    await server.shutdown();
  }
});
