import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { preview } from "vite";

async function workflow(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Add product").click();
  await page.getByLabel("Product name").fill("Inventory check");
  await page.getByLabel("Unit price").fill("29.50");
  await page.getByLabel("Opening stock").fill("9");
  await button("Create product").click();
  const item = page
    .locator("[data-product]")
    .filter({ hasText: "Inventory check" });
  await item.waitFor({ timeout: 5000 });
  assert.equal(await item.locator(".units").innerText(), "9");
  await item.click();
  await page.getByLabel("Quantity").fill("3");
  await page.getByLabel("Reason").fill("Playwright delivery");
  await button("Save adjustment").click();
  await item.getByText("12", { exact: true }).waitFor({ timeout: 5000 });
  await page.reload();
  await item.waitFor();
  assert.equal(await item.locator(".units").innerText(), "12");
  await page.getByLabel("Search products").fill("Inventory check");
  await page.getByText("1–1 matches").waitFor();
  await page.getByLabel("Stock status").selectOption("empty");
  await page.getByText("No matching products").waitFor();
  await button("Reset").click();
  await item.waitFor();
  const category = page.getByLabel("Category", { exact: true });
  const size = page.getByLabel("Rows per page");
  await category.selectOption("Audio");
  await size.selectOption("100");
  await button("Next page").click();
  await page.getByText("101–200 matches").waitFor();
  await button("Movements").click();
  await button("Inventory").click();
  await page.getByText("101–200 matches").waitFor();
  assert.equal(await category.inputValue(), "Audio");
  assert.equal(await size.inputValue(), "100");
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await button("Movements").click();
  await page.getByText("Playwright delivery").waitFor();
  const latest = page.locator(".moves.line").first();
  assert.equal(await latest.locator(".amount").innerText(), "+3");
  assert.equal(await latest.locator(".balance").innerText(), "12");
}

export async function measureBrowser(origin: string, quick: boolean) {
  const web = await preview({
    root: fileURLToPath(new URL("../", import.meta.url)),
    build: { outDir: "dist/bench" },
    preview: { host: "127.0.0.1", port: 0, proxy: { "/api": origin } },
  });
  try {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1366, height: 900 },
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      const base = web.resolvedUrls!.local[0];
      await page.goto(base);
      await page.locator("[data-product]").first().waitFor();
      const results = [];
      for (const size of [1000, 10000]) {
        const rows = await page.evaluate(
          ([n, samples]) => window.measureStockroom(n, samples),
          [size, quick ? 5 : 40],
        );
        console.log(rows);
        results.push(...rows);
      }
      await page.goto(base);
      await page.locator("[data-product]").first().waitFor();
      await workflow(page);
      assert.deepEqual(errors, []);
      return { chromium: browser.version(), results };
    } finally {
      await browser.close();
    }
  } finally {
    await web.close();
  }
}
