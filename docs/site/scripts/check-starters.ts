// Exercise the standalone examples with the same Vite configs the guides use.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { startCatalog } from "../examples/reading-list/server.ts";

const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(7000);
const errors: Error[] = [];
page.on("pageerror", (error) => errors.push(error));

async function run(folder: string, test: () => Promise<void>) {
  const vite = await createServer({
    root: join(import.meta.dirname, "../examples", folder),
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  try {
    await vite.listen();
    await page.goto(vite.resolvedUrls!.local[0]);
    await test();
    assert.deepEqual(errors, []);
  } finally {
    await page.goto("about:blank");
    await vite.close();
  }
}

try {
  await run("quickstart", async () => {
    await page.getByRole("button", { name: "Read a page" }).click();
    assert.equal(await page.locator("output").innerText(), "Pages read: 1");
  });
  const { server, url } = await startCatalog(0);
  try {
    process.env.CATALOG_URL = new URL(url).origin;
    await run("reading-list", async () => {
      await page.getByRole("link", { name: "HTTP" }).click();
      await page.getByRole("button", { name: "Load another book" }).click();
      const book = page.locator(".book").filter({ hasText: "The Odyssey" });
      await book.getByRole("button", { name: "Mark read" }).click();
      await book.getByRole("button", { name: "Mark unread" }).waitFor();
    });
  } finally {
    await server.shutdown();
  }
  console.log(
    "The quick start and the reading list connected to Node.js passed.",
  );
} finally {
  await browser.close();
}
