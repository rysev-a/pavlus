// Run after docs:build. The bundled lessons also work from disk.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  const sizes = [320, 390, 739, 960, 1101, 1280];
  const checkWidth = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      page.url(),
    );
  };
  await page.context().setOffline(true);
  await page.goto(new URL("../intro.html", import.meta.url).href);
  const buttons = page.locator("#app .book button");
  await buttons.first().click();
  assert.equal(await buttons.first().innerText(), "Mark unread");
  for (const [i, value] of [
    "toggle",
    "onSuccess",
    "false → true",
    "Mark unread",
  ].entries()) {
    await page.locator("[data-phase]").nth(i).click();
    assert.ok((await page.locator("#result").innerText()).includes(value));
  }
  await page.locator("#restart").click();
  assert.equal(await buttons.first().innerText(), "Mark read");
  for (const width of sizes) await checkWidth(width);
  await page.locator("header.site a[href='guide.html']").click();
  const files = page.locator(".editor pre");
  for (const file of await files.all()) {
    const name = await file.getAttribute("aria-label");
    if (name === "Terminal") continue;
    const source = new URL(
      `../examples/reading-list/${name === "books.json" ? "public/" : ""}${name}`,
      import.meta.url,
    );
    assert.equal(
      await file.textContent(),
      readFileSync(source, "utf8").trimEnd(),
      name!,
    );
  }
  for (const lesson of [
    "start",
    "template",
    "effects",
    "children",
    "http",
    "tests",
  ]) {
    await page.locator(`.lessons a[href="#${lesson}"]`).click();
    await page
      .locator(`[data-id="${lesson}"]:not([hidden])`)
      .waitFor({ state: "attached" });
    for (const width of sizes) await checkWidth(width);
  }
  await checkWidth(390);
  await page.locator("#chapter-select").selectOption("children");
  await page
    .locator("[data-id=children]:not([hidden])")
    .waitFor({ state: "attached" });
  await buttons.nth(1).click();
  assert.deepEqual(await buttons.allTextContents(), [
    "Mark read",
    "Mark unread",
  ]);
  assert.match(
    (await page.locator("#events").textContent()) ?? "",
    /books.time.read/,
  );
  await page.locator("#next").click();
  await page.locator("#fail").check();
  await page.locator(".more").click();
  await page.getByRole("alert").waitFor();
  await page.getByRole("button", { name: "Try again" }).click();
  await buttons.nth(2).click();
  assert.deepEqual(await buttons.allTextContents(), [
    "Mark read",
    "Mark read",
    "Mark unread",
  ]);
  assert.equal(await page.getByRole("alert").count(), 0);
  await page.locator("#restart").click();
  assert.equal(await buttons.count(), 2);
  await page
    .getByRole("link", { name: /Practice routing/ })
    .first()
    .click();
  const suffix = page.locator("#suffix");
  const address = async (value: string) => {
    await suffix.fill(value);
    await suffix.press("Enter");
  };
  const solved = page.locator("#feedback.solved");
  await page.getByRole("button", { name: "The Time Machine" }).click();
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), "/books/time");
  await page.locator("#advance").click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), "/books/time/notes");
  assert.match(await page.locator("#fields").innerText(), /\{"id":"time"\}/);
  await page.locator("#advance").click();
  const sorted = "/books/time/notes?sort=newest";
  await address(sorted);
  await solved.waitFor();
  assert.match(await page.locator(".note").first().innerText(), /Theme/);
  await page.locator("#advance").click();
  await address(sorted + "#setting");
  await solved.waitFor();
  assert.match(await page.locator(".note.selected").innerText(), /London/);
  for (const width of sizes) await checkWidth(width);
  await page.goBack();
  assert.equal(await suffix.inputValue(), sorted);
  await page.goForward();
  await page.reload();
  assert.equal(await suffix.inputValue(), sorted + "#setting");
  await page.locator("#advance").click();
  await address("/books/time/reviews");
  await solved.waitFor();
  assert.equal(await page.locator("#outlet h3").innerText(), "Page not found");
  const current = page.url();
  for (const invalid of ["../guide.html", "//other", "/books/%ZZ"]) {
    await address(invalid);
    assert.equal(page.url(), current);
  }
  await page.locator("#reset-route").click();
  assert.equal(await suffix.inputValue(), "/books/garden");
  await page.locator("#practice").selectOption({ index: 3 });
  assert.equal(await suffix.inputValue(), sorted);
  await page.locator("#hint").click();
  await suffix.press("Enter");
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), sorted + "#setting");
  assert.deepEqual(errors, []);
  console.log(
    "Intro, six lessons and routing passed offline, including history, source fidelity, responsive layouts, child scope and HTTP retry.",
  );
} finally {
  await browser.close();
}
