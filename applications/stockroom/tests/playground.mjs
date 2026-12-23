import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(7500);
const errors = [];
const writes = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/api/**", (route) => {
  if (route.request().method() === "GET") return route.continue();
  writes.push(route.request().url());
  return route.abort();
});
try {
  const dock = page.frameLocator('iframe[title="Pavlus DevTools"]');
  await page.goto("http://127.0.0.1:5199/debug.html");
  await dock.locator('[data-runtime="Node.js"]').first().waitFor();
  await page.waitForFunction(
    () =>
      window.__pavlusDebug[0].events.some((e) => e.message?.id === "stats") &&
      window.__pavlusDebug[0].events.some(
        (e) => e.message?.id === "listed" && !e.runtime,
      ),
  );
  const trace = await page.evaluate(() =>
    window.__pavlusDebug[0].events.filter((e) => e.type === "step"),
  );
  const parent = (step) =>
    trace.find((s) => s.effects.some((e) => e.uid === step.cause));
  const ids = new Set();
  for (const name of ["listed", "stats"]) {
    const reply = trace.find((s) => !s.runtime && s.message.id === name);
    const response = parent(reply);
    assert.equal(response.runtime, "Node.js");
    assert.equal(response.effects[0].type, "respond");
    const query = parent(response);
    assert.equal(query.effects[0].plugin, "pg");
    assert.equal(parent(query).message.id, "mounted");
    ids.add(query.cause);
  }
  assert.equal(ids.size, 2);
  await page.locator("#add").click();
  await page.locator("#firstField").fill("Pencil");
  await dock
    .getByText("editor.changed.name", { exact: true })
    .first()
    .waitFor();
  await dock.getByText("Playground", { exact: true }).click();
  const dialog = page.locator("dialog");
  const frame = dialog.frameLocator("iframe");
  await frame.locator("#firstField").waitFor();
  assert.equal(await frame.locator("#firstField").inputValue(), "Pencil");
  await frame.locator("#firstField").fill("Local only");
  await frame.getByLabel("Unit price").fill("1.45");
  await frame.getByText("Create product", { exact: true }).click();
  await dialog.getByText(/onError → failed/).waitFor();
  assert.equal(await page.locator("#firstField").inputValue(), "Pencil");
  await dialog
    .locator("details")
    .filter({ hasText: "http" })
    .locator("summary")
    .click();
  const pending = page.waitForEvent("download");
  await dialog
    .locator("details")
    .filter({ hasText: "http" })
    .getByText("Export test")
    .click();
  const download = await pending;
  const source = await readFile(await download.path(), "utf8");
  assert.match(source, /Local only/);
  assert.match(source, /Editor as subject/);
  if (process.env.PAV_TEST_OUT) await download.saveAs(process.env.PAV_TEST_OUT);
  await dialog
    .getByLabel("Simulated reply payload")
    .fill('{"status":409,"data":{"error":"Out of stock"}}');
  await dialog.getByText(/onError → failed/).click();
  await frame.getByText("Out of stock", { exact: true }).waitFor();
  await dialog.getByText("Reset", { exact: true }).click();
  assert.equal(await frame.locator("#firstField").inputValue(), "Pencil");
  await dialog.getByLabel("Close Playground").click();
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
  console.log(
    "Stockroom HTTP traces, captured editor, local save, export, mock error and reset passed.",
  );
} finally {
  await browser.close();
}
