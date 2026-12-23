// Exercise the standalone examples with the same Vite configs the guides use.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, createServer } from "vite";
import { startCatalog } from "../examples/reading-list/server.ts";

const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(7000);
const errors: Error[] = [];
page.on("pageerror", (error) => errors.push(error));

async function run(root: string, test: () => Promise<void>) {
  const vite = await createServer({
    root,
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

const repo = join(import.meta.dirname, "../../..");
const cwd = mkdtempSync(join(repo, ".check-starters-"));
function generate(type: "frontend" | "fullstack") {
  const cli = join(repo, "framework/client/bin/pavlus.mjs");
  execFileSync(
    process.execPath,
    [cli, "new", type, "--" + type, "--skip-install"],
    { cwd },
  );
  return join(cwd, type);
}

try {
  await run(join(generate("frontend"), "frontend"), async () => {
    await page.getByRole("button", { name: "Read a page" }).click();
    assert.equal(await page.locator("output").innerText(), "Pages read: 1");
  });
  const app = generate("fullstack");
  await build({ root: join(app, "frontend"), logLevel: "error" });
  const api = await import(pathToFileURL(join(app, "backend/main.ts")).href);
  for (const dev of [true, false]) {
    const greeting = await api.start(0, dev);
    try {
      await page.goto(greeting.url);
      const button = page.getByRole("button", { name: "Say hello" });
      assert.ok(
        await page.evaluate(() =>
          Array.from(document.styleSheets).some(
            (sheet) =>
              sheet.href?.endsWith("/style.css") && sheet.cssRules.length > 0,
          ),
        ),
        "The browser must receive and parse the starter stylesheet",
      );
      const reply = page.waitForResponse(greeting.url + "/api/hello");
      await button.click();
      assert.equal((await reply).status(), 200);
      await page
        .getByRole("status")
        .filter({ hasText: "Hello from Pavlus!" })
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.goto("about:blank");
      await greeting.server.shutdown();
    }
  }
  const { server, url } = await startCatalog(0);
  try {
    process.env.CATALOG_URL = new URL(url).origin;
    await run(
      join(import.meta.dirname, "../examples/reading-list"),
      async () => {
        await page.getByRole("link", { name: "HTTP" }).click();
        await page.getByRole("button", { name: "Load another book" }).click();
        const book = page.locator(".book").filter({ hasText: "The Odyssey" });
        await book.getByRole("button", { name: "Mark read" }).click();
        await book.getByRole("button", { name: "Mark unread" }).waitFor();
      },
    );
  } finally {
    await server.shutdown();
  }
  console.log(
    "Generated frontend, fullstack and the reading list connected to Node.js passed.",
  );
} finally {
  await browser.close();
  rmSync(cwd, { recursive: true, force: true });
}
