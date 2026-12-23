import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "./main.ts";

test("GET /api/hello returns the greeting", async (t) => {
  const { server, url } = await start(0);
  t.after(() => server.shutdown());
  const response = await fetch(url + "/api/hello");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: "Hello from Pavlus!" });
});
