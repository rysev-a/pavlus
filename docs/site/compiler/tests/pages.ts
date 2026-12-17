// Run after a production build. The shared guide checks cover the three labs.
import assert from "node:assert/strict";

import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const base = new URL("../index.html", import.meta.url).href;
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.context().setOffline(true);
  const hash = () => new URL(page.url()).hash;
  const click = (selector: string) => page.locator(selector).click();
  const text = (selector: string) => page.locator(selector).innerText();

  await page.goto(base);
  assert.equal(hash(), "#string-1");
  await click("#next");
  assert.equal(hash(), "#string-2");
  await page.keyboard.press("ArrowLeft");
  assert.equal(hash(), "#string-1");
  for (const [index, prefix] of [
    "string",
    "lines-template",
    "id-template",
    "if-template",
    "place-idea",
  ].entries()) {
    await click(`[data-deck="${index}"]`);
    assert.equal(hash(), "#" + prefix + "-1");
    assert.equal(await page.locator("#decks [aria-current]").count(), 1);
    await page.keyboard.press("End");
    assert.match(hash(), /all-1$/);
    await page.keyboard.press("Home");
    assert.equal(hash(), "#" + prefix + "-1");
  }
  await click("#play");
  assert.equal(await page.locator("#play").getAttribute("aria-label"), "Pause");
  await click("#play");
  await click("#speed");
  assert.equal(await text("#speed"), "2×");
  await page.goto(base + "#lines-update-4");
  await click("[data-name=Bob]");
  assert.match(await text("#live-mount"), /Bob/);
  assert.match(await text("#live-patch"), /text/);
  await page.goto(base + "#id-update-3");
  await click("[data-act=mount]");
  assert.equal(await text("[data-act=mount]"), "Build it again");

  await page.goto(
    new URL("../details/index.html#belt-list-1", import.meta.url).href,
  );
  const slider = page.locator("#scrub");
  await click("#next");
  assert.equal(hash(), "#belt-list-2");
  await page.reload();
  assert.equal(await slider.inputValue(), "1");
  for (const name of ["tree", "forms", "map", "belt", "wires"]) {
    await click("#tab-" + name);
    assert.equal(hash(), `#${name}-list-2`);
    assert.ok((await text("#stage .scene")).length);
  }
  await slider.fill("35");
  await click("[data-probe=users]");
  assert.ok(await page.locator("#stage .is-hot").count());
  await page.keyboard.press("1");
  for (const item of await page.locator("[data-lesson]").all()) {
    await item.click();
    assert.equal(await slider.inputValue(), "0");
    await slider.fill((await slider.getAttribute("max"))!);
    assert.ok((await text("#say h2")).length);
  }
  await click("#write");
  await page.locator("#own-state").fill("{");
  await click("#own-go");
  assert.match(await text("#own-error"), /valid JSON/);
  await page.locator("#own-template").fill("p Hello {user}");
  await page.locator("#own-state").fill('{"user":"Ann"}');
  await page.locator("#own-next").fill('{"user":"Bob"}');
  await click("#own-go");
  assert.equal(hash(), "#belt-own-1");
  assert.equal(await page.locator("#writer").count(), 0);
  await slider.fill((await slider.getAttribute("max"))!);
  assert.match(await text("#stage"), /Bob/);
  assert.deepEqual(errors, []);
  console.log(
    "Slides, live examples, diagram views, lessons, deep links and template editor passed in Chromium.",
  );
} finally {
  await browser.close();
}
