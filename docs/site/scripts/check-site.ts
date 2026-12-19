// Exercise the real UI kit publisher, including /<repo>/docs/ and deep links.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { pages } from "../pages.mjs";

const site = join(import.meta.dirname, "..");
const outDir = mkdtempSync(join(tmpdir(), "pavlus-pages-"));
process.env.UI_KIT_BASE = "/pavlus/";
const config = {
  root: join(site, "../../framework/ui-kit"),
  build: { outDir },
  logLevel: "error" as const,
};
const browser = await chromium.launch();
let server: Awaited<ReturnType<typeof preview>> | undefined;
try {
  await build(config);
  for (const path of pages) {
    assert.ok(
      readFileSync(
        join(site, path === "index.html" ? "docs.html" : path),
        "utf8",
      ).replace(/<a [^>]*aria-label="Pavlus home"[^>]*>/, (link) =>
        link.replace(/href="[^"]*"/, 'href="/pavlus/"'),
      ) === readFileSync(join(outDir, "docs", path), "utf8"),
      path,
    );
  }
  server = await preview({ ...config, preview: { port: 0 } });
  const home = server.resolvedUrls!.local[0];
  const base = new URL("docs/", home).href;
  // Use a clean context with the real HTTP cache enabled, before installing routes.
  const guide = await browser.newPage({
    viewport: { width: 390, height: 800 },
  });
  guide.setDefaultTimeout(5000);
  const sockets: string[] = [];
  guide.on("websocket", (ws) => sockets.push(ws.url()));
  const guideErrors: string[] = [];
  guide.on("pageerror", (e) => guideErrors.push(e.message));
  const measurements = () =>
    guide.evaluate(() =>
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((r) => r.name.includes("/pavlus-assets/"))
        .map((r) => ({
          file: r.name.split("/").pop()!.slice(65),
          size: r.encodedBodySize,
          transfer: r.transferSize,
        }))
        .sort((a, b) => a.file.localeCompare(b.file)),
    );
  for (const warm of [false, true]) {
    if (warm) await guide.getByRole("button", { name: "Reload page" }).click();
    else await guide.goto(base + "rust.html#cache-demo");
    await guide.waitForSelector("html[data-status=live]");
    const panel = guide.locator("#cache-demo");
    const initial = await measurements();
    assert.deepEqual(
      initial.map((r) => r.file),
      [
        "boot.js",
        "cache.wasm",
        "core.js",
        "dom.js",
        "events.js",
        "guide.js",
        "modules.js",
        "session.js",
        "store.js",
        "timings.js",
      ],
    );
    await panel.getByRole("button", { name: "Show files" }).click();
    await panel.locator(".cache-row").first().waitFor();
    const rows = await measurements();
    assert.equal(rows.length, initial.length + 1);
    assert.ok(rows.some((r) => r.file === "files.js"));
    assert.equal(await panel.locator(".cache-row").count(), rows.length);
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    for (const suffix of [".js", ".wasm"]) {
      const files = rows.filter((r) => r.file.endsWith(suffix));
      console.log(
        "Static docs",
        warm ? "reload" : "cold",
        suffix,
        "body",
        files.reduce((a, r) => a + r.size, 0),
        "transfer",
        files.reduce((a, r) => a + r.transfer, 0),
      );
      for (const row of files) {
        assert.ok(
          row.size > 0 && (warm ? row.transfer === 0 : row.transfer > 0),
          JSON.stringify(row),
        );
      }
    }
    assert.equal(
      await panel.locator(".cache-summary strong").last().innerText(),
      warm ? "11 / 11" : "0 / 11",
    );
    await panel.getByRole("button", { name: "Hide files" }).click();
    await panel.locator(".cache-row").first().waitFor({ state: "detached" });
  }
  assert.deepEqual(sockets, []);
  assert.deepEqual(guideErrors, []);
  await guide.close();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message + " " + page.url()));
  await page.goto(home);
  assert.equal(page.url(), home);
  await page.locator(".hero h1").waitFor();
  const header = page.locator("header.site");
  const headerLinks = () =>
    header.locator(".site-row a").evaluateAll((links) =>
      links.map((a) => ({
        label: a.textContent?.trim(),
        url: (a as HTMLAnchorElement).href,
        font: getComputedStyle(a).font,
        padding: getComputedStyle(a).padding,
      })),
    );
  const landingLinks = await headerLinks();
  const map = page.locator(".site-map");
  assert.deepEqual(await map.locator("h3").allTextContents(), [
    "Guides",
    "Docs",
    "UI kit",
    "DevTools",
  ]);
  for (const url of await map
    .locator("a")
    .evaluateAll((items) =>
      items.map((item) => (item as HTMLAnchorElement).href),
    )) {
    assert.ok(url.startsWith(base) || url.startsWith(home + "ui-kit"), url);
  }
  assert.equal(
    await map
      .getByRole("link", { name: "Project dashboard" })
      .getAttribute("href"),
    "ui-kit/templates/dashboard",
  );
  assert.deepEqual(await header.locator(".site-row nav a").allTextContents(), [
    "Guides",
    "Docs",
    "UI kit",
    "DevTools",
    "GitHub ↗",
  ]);
  const guides = header.getByRole("link", { name: "Guides", exact: true });
  const lessons = page.getByRole("navigation", { name: "Guide sections" });
  const docs = header.getByRole("link", { name: "Docs", exact: true });
  const overview = header.getByRole("link", { name: "Overview" });
  const topics = page.getByRole("navigation", {
    name: "Documentation sections",
  });
  await page.locator('.hero a[href="#flow-demo"]').click();
  assert.equal(page.url(), home + "#flow-demo");
  await header.getByRole("link", { name: "UI kit" }).click();
  assert.equal(page.url(), home + "ui-kit");
  await page.getByRole("heading", { name: "UI kit", exact: true }).waitFor();
  assert.deepEqual(await headerLinks(), landingLinks);
  assert.equal(await header.locator("a.on").innerText(), "UI kit");
  const search = page.getByRole("searchbox", { name: "Search elements" });
  const cards = page.locator(".specimen");
  assert.equal(await cards.count(), 12);
  await search.fill("button");
  assert.equal(await cards.count(), 1);
  await search.fill("no-such-control");
  await page.getByText("No matching elements").waitFor();
  await page.getByRole("button", { name: "Clear search" }).click();
  assert.equal(await search.inputValue(), "");
  const sections = page.getByRole("navigation", { name: "UI kit sections" });
  await sections.getByRole("link", { name: /Blocks/ }).click();
  assert.equal(page.url(), home + "ui-kit/blocks");
  assert.equal(await cards.count(), 5);
  await page.locator(".task input").last().click();
  assert.equal(
    await page.locator(".pv-tasks p").innerText(),
    "3 of 3 tasks complete",
  );
  await sections.getByRole("link", { name: /Templates/ }).click();
  assert.equal(await cards.count(), 2);
  assert.equal(
    await page.locator(".pv-tasks p").innerText(),
    "2 of 3 tasks complete",
  );
  const role = page.locator(".pv-team select").first();
  await role.selectOption({ label: "Owner" });
  const panels = page.locator(".pv-settings nav button");
  await panels.nth(1).click();
  await page.getByText("Play sounds").click();
  await page.getByText("Notification sounds are muted.").waitFor();
  await panels.first().click();
  assert.equal(await role.locator("option:checked").innerText(), "Owner");
  const languagePicker = header.locator(".kit-language select");
  await languagePicker.selectOption("ru");
  assert.equal(await page.locator("html").getAttribute("lang"), "ru");
  assert.equal(await role.locator("option:checked").innerText(), "Владелец");
  await panels.nth(1).click();
  await page.getByText("Звук уведомлений отключён.").waitFor();
  await panels.nth(2).click();
  const comment = page.locator(".pv-feedback textarea");
  await comment.fill("Спасибо, ¡gracias!");
  await page.setViewportSize({ width: 390, height: 800 });
  await languagePicker.selectOption("es");
  assert.equal(await comment.inputValue(), "Спасибо, ¡gracias!");
  await page.getByText("Enviar opinión").click();
  await page.getByText("¡Gracias por tu opinión!").waitFor();
  assert.equal(page.url(), home + "ui-kit/templates");
  await page.reload();
  await page.getByRole("heading", { name: "Kit de UI", exact: true }).waitFor();
  assert.equal(await languagePicker.inputValue(), "es");
  await page.getByRole("link", { name: /Elementos/ }).click();
  const buscar = page.getByRole("searchbox", { name: "Buscar elementos" });
  await buscar.fill("boton");
  assert.equal(await cards.count(), 1);
  await buscar.fill("");
  await languagePicker.selectOption("en");
  await sections.getByRole("link", { name: /Elements/ }).click();
  await page.locator('[data-example="button"] .card-info').click();
  assert.equal(page.url(), home + "ui-kit/button");
  const buttonTitle = page.getByRole("heading", {
    name: "Button",
    exact: true,
  });
  await buttonTitle.waitFor();
  await page.reload();
  await buttonTitle.waitFor();
  const follow = page.locator(".pv-follow");
  await follow.click();
  assert.equal(await follow.getAttribute("aria-pressed"), "true");
  const files = page.locator(".file-tabs select");
  await files.selectOption({ label: "labels.ts" });
  await languagePicker.selectOption("ru");
  assert.equal(await follow.innerText(), "Вы подписаны");
  assert.match(
    await page.locator(".source-window pre").innerText(),
    /Подписаться/,
  );
  assert.equal(await page.locator(".file-bar span").innerText(), "labels.ts");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await languagePicker.selectOption("en");
  await page.locator(".reset").click();
  assert.equal(await follow.getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "button.ts", exact: true }).click();
  await page.locator(".source-window pre .tk-kw").first().waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(home).origin,
  });
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    await page.locator(".source-window pre").textContent(),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(await headerLinks(), landingLinks);
  await docs.click();
  assert.equal(page.url(), base + "docs.html");
  assert.deepEqual(await topics.locator("a").allTextContents(), [
    "Overview",
    "Intro",
    "Data flow",
    "Compiler",
    "Performance",
    "Rust + Wasm",
  ]);
  assert.equal(
    await topics.locator(".section-group").textContent(),
    "Under the hood",
  );
  await page.locator('#menu a[href="#server"]').click();
  assert.match(await page.locator("#server").innerText(), /pg.query/);
  await topics.getByRole("link", { name: "Performance" }).click();
  const results = page.locator(".results tbody");
  assert.equal(await results.locator("tr").count(), 6);
  assert.equal(await results.locator("meter").count(), 24);
  for (const name of ["Angular", "Pavlus", "React", "Solid", "Svelte", "Vue"])
    await results.getByRole("rowheader", { name: new RegExp(name) }).waitFor();
  await topics.getByRole("link", { name: "Rust" }).click();
  assert.equal(page.url(), base + "rust.html");
  const trace = page.locator("#delivery");
  const selectStep = (name: string) =>
    trace.getByRole("button", { name }).click();
  const listing = trace.locator("pre");
  await selectStep("thread.wasm + JS");
  assert.match(await listing.innerText(), /composer\.js/);
  assert.match(await listing.innerText(), /store\.js/);
  assert.match(await listing.innerText(), /modules\.js/);
  assert.match(
    await page.locator("#lazy-children pre").innerText(),
    /plugin: "panel"/,
  );
  assert.match(
    await page.locator("#handshake pre").innerText(),
    /store\.updated/,
  );
  await selectStep("Source");
  assert.match(await listing.innerText(), /Frame::Binary/);
  await selectStep("Next step");
  assert.match(await listing.innerText(), /WebAssembly\.compile/);
  await selectStep("Example");
  await selectStep("diff() → DOM");
  assert.match(await listing.innerText(), /Helpful · 3/);
  await selectStep("TypeScript · Plugin");
  await selectStep("04 plugins");
  assert.match(await listing.innerText(), /"plugins": \["gallery"\]/);
  await selectStep("JavaScript");
  assert.match(await listing.innerText(), /app.use/);
  await selectStep("Play");
  await trace
    .getByRole("button", { name: "Replay" })
    .waitFor({ timeout: 7000 });
  assert.match(await listing.innerText(), /"paint"/);
  await overview.click();
  await topics.getByRole("link", { name: "Intro" }).click();
  assert.equal(page.url(), base + "intro.html");
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await topics.getByRole("link", { name: "Data flow" }).click();
  assert.equal(page.url(), base + "modules.html");
  await topics.getByRole("link", { name: "Compiler" }).click();
  await page.locator("#decks").waitFor();
  await header.getByRole("button", { name: "Choose compiler lab" }).click();
  await page
    .getByRole("navigation", { name: "Compiler labs" })
    .getByText("Diagrams")
    .click();
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await topics.getByRole("link", { name: "Data flow" }).click();
  assert.equal(page.url(), base + "modules.html");
  assert.equal(await topics.locator(".on").innerText(), "Data flow");
  await page.goBack();
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await page.goForward();
  assert.equal(await topics.locator(".on").innerText(), "Data flow");
  await overview.click();
  assert.equal(page.url(), base + "docs.html");
  // Pages uses the UI kit shell for a component URL that has no HTML file.
  await page.route("**/ui-kit/button", (route) =>
    route.fulfill({
      path: join(outDir, "404.html"),
      contentType: "text/html",
      status: 404,
    }),
  );
  await page.goto(home + "ui-kit/button");
  await buttonTitle.waitFor();
  const headerHeights = new Map<number, number>();
  for (const path of pages) {
    const url = base + path.replace(/index\.html$/, "");
    const response = await page.goto(url);
    assert.equal(response?.status(), 200, url);
    // Terminal history also contains ordinary command output.
    const missing = await page
      .locator("pre:not(#history), [data-listing]")
      .evaluateAll((blocks) =>
        blocks
          .filter(
            (block) =>
              block.textContent?.trim() &&
              !block.querySelector('[class*="tk-"]'),
          )
          .map((block) => block.textContent?.trim().slice(0, 60)),
      );
    assert.deepEqual(
      missing,
      [],
      "Unhighlighted code on " + path + ": " + missing.join(", "),
    );
    const nav = page.locator("header.site");
    assert.equal(
      await nav
        .getByRole("link", { name: "UI kit" })
        .evaluate((a) => (a as HTMLAnchorElement).href),
      home + "ui-kit",
      url,
    );
    assert.equal(
      await nav
        .getByRole("link", { name: "Docs", exact: true })
        .evaluate((a) => (a as HTMLAnchorElement).href),
      base + "docs.html",
      url,
    );
    assert.equal(
      await page
        .locator("header.site a.brand")
        .evaluate((a) => (a as HTMLAnchorElement).href),
      home,
      url,
    );
    if (path !== "index.html")
      assert.equal(
        await page
          .locator("header.site #site-links a[aria-current=page]")
          .count(),
        1,
        url,
      );
    for (const width of [320, 390, 739, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      if (path !== "devtools.html") {
        const layout = await nav.evaluate((el) => {
          const main = el.querySelector(".site-row")!.getBoundingClientRect();
          const strip = el
            .querySelector(".section-links")!
            .getBoundingClientRect();
          const logo = el.querySelector(".brand")!.getBoundingClientRect();
          const overview = el
            .querySelector(".section-links a")!
            .getBoundingClientRect();
          return {
            height: el.clientHeight,
            stacked: strip.top >= main.bottom,
            aligned: Math.abs(logo.left - overview.left) < 1,
            visible: Array.from(el.querySelectorAll(".site-row a")).every(
              (link) => {
                const box = link.getBoundingClientRect();
                return (
                  box.width > 0 && box.left >= 0 && box.right <= innerWidth
                );
              },
            ),
          };
        });
        if (!headerHeights.has(width)) headerHeights.set(width, layout.height);
        assert.equal(layout.height, headerHeights.get(width), url);
        assert.ok(layout.stacked && layout.visible, url);
        if (width === 1200) assert.ok(layout.aligned, url);
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        url,
      );
    }
  }
  await page.goto(base + "frontend.html");
  await page.waitForURL(base + "compiler/lists/index.html");
  await page.goto(base + "server.html");
  await page.waitForURL(base + "docs.html#server");
  await page.goto(base);
  await page.locator("#framework").waitFor();
  await header.getByRole("link", { name: "DevTools" }).click();
  assert.equal(
    await page.locator("#install ~ .install-grid a[href$='.zip']").count(),
    2,
  );
  const storeLink = page.getByRole("link", { name: "Add to Chrome" });
  const extensionId = process.env.PAVLUS_CHROME_EXTENSION_ID;
  assert.equal(await storeLink.count(), extensionId ? 1 : 0);
  if (extensionId) {
    assert.equal(
      await storeLink.getAttribute("href"),
      `https://chromewebstore.google.com/detail/${extensionId}`,
    );
    assert.equal(await storeLink.getAttribute("target"), "_blank");
  }
  const chromeLink = page.getByRole("link", { name: "Set up for Chrome" });
  const guideDialog = page.getByRole("dialog", { name: "Set up for Chrome" });
  await chromeLink.click();
  await guideDialog.waitFor();
  assert.equal(
    await guideDialog.getByRole("link").getAttribute("href"),
    await page
      .getByRole("link", { name: "Download for Chrome", includeHidden: true })
      .getAttribute("href"),
  );
  assert.match(
    await guideDialog.innerText(),
    /Turn on Developer mode and choose Load unpacked/,
  );
  await page.keyboard.press("Escape");
  await guideDialog.waitFor({ state: "hidden" });
  assert.ok(await chromeLink.evaluate((el) => document.activeElement === el));
  await page.goto(base + "devtools.html#chrome-setup");
  await guideDialog.waitFor();
  await page.reload();
  await guideDialog.waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(base).origin,
  });
  await guideDialog.getByRole("button", { name: "Copy" }).click();
  await guideDialog.getByRole("button", { name: "Copied" }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "chrome://extensions",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(
    await guideDialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await guideDialog.getByRole("button", { name: "Close" }).click();
  await guideDialog.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.locator("#increment").click();
  assert.equal(await page.locator("#count").innerText(), "1");

  // Both panels are real. Only the live counter may change the page store.
  await page.locator("#counter-dock summary").click();
  const live = page.frameLocator("#counter-panel");
  await live.getByRole("button", { name: "Time travel" }).click();
  await live.getByRole("button", { name: "Undo" }).click();
  await page.locator("#count", { hasText: "0" }).waitFor();
  await live.getByRole("button", { name: "Redo" }).click();
  await page.locator("#count", { hasText: "1" }).waitFor();
  await page.locator("#counter-dock summary").click();
  const board = page.locator('[data-tour="board"]');
  await board.getByRole("button", { name: "Card 8", exact: true }).click();
  await board.getByRole("button", { name: /Board · out/ }).click();
  assert.match(await board.locator("pre").innerText(), /card\.8\.saved/);
  await page.locator("#testing ~ .code-example summary").first().click();
  assert.match(
    await page.locator("#testing ~ .code-example pre").first().innerText(),
    /board\.card\.7\.save/,
  );
  const eventMap = page.locator('[data-tour="inventory"]');
  await eventMap.getByRole("button", { name: /editor\.mounted/ }).click();
  await eventMap.getByRole("button", { name: "Isolate flow" }).click();
  assert.equal(await eventMap.locator("button.dim").count(), 2);
  await eventMap.getByRole("button", { name: /dom\.focus/ }).click();
  assert.match(await eventMap.locator("pre").innerText(), /#name/);
  await eventMap.getByRole("button", { name: "Add stock" }).click();
  assert.equal(await eventMap.locator(".registration").count(), 1);
  const fullStack = page.locator('[data-tour="orbit"]');
  const patches = fullStack.locator(".map-stop", { hasText: "dom.patch" });
  assert.equal(await patches.count(), 2);
  await fullStack.getByRole("button", { name: "Save post" }).click();
  assert.equal(await patches.count(), 1);
  assert.match(await patches.innerText(), /Tab 1/);

  // The downloaded files should also open through the standard import path.
  const boardPreview = page.frameLocator("#board-panel");
  await page.locator("#board-panel").scrollIntoViewIfNeeded();
  await boardPreview.getByText("Why?", { exact: true }).waitFor();
  for (const trace of ["inventory", "orbit"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(`a[download="${trace}.json"]`).click(),
    ]);
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      boardPreview
        .getByRole("button", { name: "Open trace", exact: true })
        .click(),
    ]);
    await picker.setFiles(await download.path());
    await boardPreview
      .locator(
        `.entry[title="${trace === "inventory" ? "stockChanged" : "posts.like"}"]`,
      )
      .waitFor();
    const [standalone] = await Promise.all([
      page.waitForEvent("popup"),
      page.locator(`a[href$="?trace=${trace}"]`).click(),
    ]);
    standalone.setDefaultTimeout(4000);
    await standalone.getByText("Offline", { exact: true }).waitFor();
    if (trace === "inventory") {
      await standalone.locator('.entry[title="save"]').click();
      await standalone.locator(".stateField", { hasText: "draft" }).click();
      assert.match(
        await standalone.locator(".writeHistory").innerText(),
        /Field Two/,
      );
      await standalone.getByRole("button", { name: "Previous write" }).click();
      assert.match(
        await standalone.locator(".writeHistory").innerText(),
        /Field One/,
      );
    } else {
      const actions = await standalone
        .getByLabel("Jump to action")
        .textContent();
      assert.match(actions!, /posts\.like/);
      assert.match(actions!, /posts\.save/);
    }
    await standalone.close();
  }
  await page.getByRole("link", { name: "Try the interactive example" }).click();
  await page
    .locator("#panel")
    .getByText("Why?", { exact: true })
    .first()
    .waitFor();
  await page.goto(home);
  await page.locator("#fv-next").click();
  const counter = page.locator(".fv-counter");
  assert.match(await counter.innerText(), /^Step 2 /);
  await page.locator("#fv-play").click();
  await page.waitForFunction(() =>
    document.querySelector(".fv-counter")?.textContent?.startsWith("Step 4 "),
  );
  await page.locator("#fv-dots-g circle").nth(6).click();
  assert.match(await counter.innerText(), /^Step 7 /);
  assert.match(await page.locator("#fv-play").innerText(), /Play/);
  await page.locator("#fv-prev").click();
  assert.match(await counter.innerText(), /^Step 6 /);
  await docs.click();
  const pipeline = page.locator("#part1 .compiler-figure");
  await page.locator('#menu a[href="#part1"]').click();
  assert.equal(
    await page.locator('#menu [aria-current="location"]').textContent(),
    "Compiler pipeline",
  );
  assert.equal(await pipeline.locator(".syntax-node").count(), 4);
  await pipeline.locator("summary").click();
  assert.match(
    await pipeline.locator(".codecard").first().innerText(),
    /function diff/,
  );
  await pipeline.locator("summary").click();
  const data = JSON.parse((await page.locator("#steps-data").textContent())!);
  assert.deepEqual(
    data.users.map(({ json }: { json: string }) =>
      JSON.parse(json).map((p: { op: string }) => p.op),
    ),
    [["text"], ["move"], []],
  );
  for (const button of await page.locator(".step-btn").all()) {
    await button.click();
    const { ex, step } = await button.evaluate(
      (b) => (b as HTMLElement).dataset,
    );
    const item = data[ex!][step!];
    assert.equal(
      await page.locator(`[data-patches="${ex}"]`).textContent(),
      item.json,
    );
    assert.equal(
      await page.locator(`[data-label="${ex}"]`).textContent(),
      item.label,
    );
    assert.equal(await button.getAttribute("aria-pressed"), "true");
  }
  await page.locator('#menu a[href="compiler/lists/index.html"]').click();
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await header.getByRole("button", { name: "Choose compiler lab" }).click();
  await page
    .getByRole("navigation", { name: "Compiler labs" })
    .getByText("Nested rows")
    .click();
  await page.locator("#scrub").waitFor();
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await guides.click();
  assert.equal(page.url(), base + "guides.html");
  assert.deepEqual(await lessons.locator("a").allTextContents(), [
    "Quick start",
    "Reading list",
    "Composition",
    "Routing",
    "Backend",
    "Orbit",
  ]);
  await page.locator("#app button").click();
  assert.equal(await page.locator("#app output").innerText(), "Pages read: 1");
  await page.locator('.learning-path a[href="composition/index.html"]').click();
  await page.locator("#route .level").first().waitFor();
  assert.equal(await guides.getAttribute("aria-current"), "page");
  assert.equal(await lessons.locator(".on").innerText(), "Composition");
  await page.locator('header a[href="../guide.html"]').click();
  await page.locator(".lessons").waitFor();
  await lessons.getByRole("link", { name: "Backend" }).click();
  assert.match(await page.locator("main").innerText(), /GET \/books.json/);
  await lessons.getByRole("link", { name: "Orbit" }).click();
  assert.equal(page.url(), base + "orbit-guide.html");
  const suffix = "/books/time/notes?sort=newest#setting";
  await page.goto(base + "guide/routing" + suffix);
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
  assert.equal(await lessons.locator(".on").innerText(), "Routing");
  await docs.click();
  await topics.getByRole("link", { name: "Compiler" }).click();
  await page.locator("#decks").waitFor();
  // Simulate Pages serving the fallback for an unknown nested route.
  const lesson = base + "guide/routing" + suffix;
  await page.route("**/docs/guide/routing/**", (route) =>
    route.fulfill({
      path: join(outDir, "404.html"),
      contentType: "text/html",
      status: 404,
    }),
  );
  await page.goto(lesson, { waitUntil: "commit" });
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
  assert.equal(page.url(), lesson);
  assert.match(await page.locator(".note.selected").innerText(), /London/);
  await page.goto(home + "ui-kit/templates/dashboard");
  await page
    .getByRole("combobox", { name: "Related files" })
    .selectOption({ label: "blocks/tasks.pavlus" });
  await page.locator(".source-window pre .tk-tag").first().waitFor();
  assert.equal(
    await page.locator(".file-bar span").innerText(),
    "blocks/tasks.pavlus",
  );
  const [archive] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download ZIP" }).click(),
  ]);
  assert.equal(archive.suggestedFilename(), "pavlus-dashboard.zip");
  assert.equal(await archive.failure(), null);
  assert.deepEqual(errors, []);
  console.log(
    "Published pages, mobile layouts, patch output, flow controls and nested navigation passed.",
  );
} finally {
  await browser.close();
  await server?.close();
  rmSync(outDir, { recursive: true, force: true });
}
