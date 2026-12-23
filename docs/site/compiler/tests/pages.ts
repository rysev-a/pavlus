// Run after a production build. The shared guide checks cover the interactive labs.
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

  await page.goto(base + "#string-1");
  await page.waitForURL(new URL("../../docs.html#part1", import.meta.url).href);
  assert.equal(await page.locator("#decks").count(), 0);
  assert.equal(await page.locator(".compiler-lab iframe").count(), 3);
  await click('#menu a[href="#compiler-diagrams"]');
  const embedded = page.frameLocator("#compiler-diagrams iframe");
  await embedded.locator("#lessons select").selectOption("1");
  await embedded.locator("#next").click();
  assert.equal(await embedded.locator("#scrub").inputValue(), "1");
  assert.equal(hash(), "#compiler-diagrams");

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

  // The short chapters take a larger share of the track on narrow screens.
  await page.setViewportSize({ width: 360, height: 760 });
  const ticks = page.locator("#track .ticks span");
  const last = (await ticks.count()) - 1;
  const center = async (index: number) => {
    const box = (await ticks.nth(index).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await click("#play");
  await page.mouse.click(...await center(1));
  assert.equal(await slider.inputValue(), "1");
  assert.equal(await page.locator("#play").getAttribute("aria-label"), "Play");
  await page.mouse.move(...await center(0));
  await page.mouse.down();
  assert.equal(await slider.inputValue(), "0");
  for (const i of [last - 2, last, 2]) {
    await page.mouse.move(...await center(i));
    assert.equal(await slider.inputValue(), String(i));
  }
  await page.mouse.up();
  await page.mouse.move(...await center(0));
  assert.equal(await slider.inputValue(), "2");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await slider.inputValue(), "1");
  assert.ok(await ticks.nth(1).evaluate((tick) => tick.classList.contains("is-here")));
  assert.ok(await page.locator("#scrub, .ticks").evaluateAll((els) =>
    els.every((el) => getComputedStyle(el).outlineStyle === "none"),
  ));
  await page.setViewportSize({ width: 1280, height: 720 });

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
    "Template engine, embedded examples, diagram views, lessons, deep links and template editor passed in Chromium.",
  );
} finally {
  await browser.close();
}
