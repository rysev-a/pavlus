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
  assert.deepEqual(await header.locator(".site-row nav a").allTextContents(), [
    "Docs",
    "UI kit",
    "DevTools",
    "GitHub ↗",
  ]);
  const docs = header.getByRole("link", { name: "Docs", exact: true });
  const topics = page.getByRole("navigation", {
    name: "Documentation sections",
  });
  await page.locator('.hero a[href="#flow-demo"]').click();
  assert.equal(page.url(), home + "#flow-demo");
  await page.getByRole("link", { name: "UI kit" }).click();
  assert.equal(page.url(), home + "ui-kit");
  await page
    .getByRole("heading", { name: "Components", exact: true })
    .waitFor();
  assert.deepEqual(await headerLinks(), landingLinks);
  assert.equal(await header.locator("a.on").innerText(), "UI kit");
  const search = page.getByRole("searchbox", { name: "Search components" });
  const cards = page.locator(".catalog .home__card");
  assert.equal(await cards.count(), 60);
  assert.equal(await page.locator(".catalog__sample:not(:has(*))").count(), 0);
  await search.fill("button");
  await page.waitForFunction(
    () => document.querySelectorAll(".catalog article").length === 2,
  );
  await search.fill("no-such-control");
  await page.getByText("No matching components.", { exact: false }).waitFor();
  await search.fill("");
  await cards.first().getByRole("link").click();
  await page.getByRole("tab", { name: "Source", exact: true }).click();
  await page.locator(".k-source__line").first().waitFor();
  await page.getByRole("tab", { name: "Preview", exact: true }).click();
  const sections = page.getByRole("navigation", { name: "UI kit sections" });
  const pane = page.locator(".ui-shell-body");
  await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await sections.getByRole("link", { name: "Blocks" }).click();
  assert.equal(page.url(), home + "ui-kit/blocks");
  assert.equal(await pane.evaluate((el) => el.scrollTop), 0);
  await sections.getByRole("link", { name: "Components" }).click();
  await page.locator('.ui-sidebar a[href$="/ui-kit/button"]').click();
  assert.equal(page.url(), home + "ui-kit/button");
  const buttonTitle = page.getByRole("heading", {
    name: "Button",
    exact: true,
  });
  await buttonTitle.waitFor();
  await page.reload();
  await buttonTitle.waitFor();
  assert.deepEqual(await headerLinks(), landingLinks);
  await page.setViewportSize({ width: 390, height: 800 });
  const sidebar = page.locator(".ui-shell-aside");
  await sidebar.waitFor({ state: "hidden" });
  await sections.getByRole("button", { name: "Toggle the sidebar" }).click();
  await sidebar.getByRole("link", { name: "Button Group" }).click();
  await sidebar.waitFor({ state: "hidden" });
  assert.equal(page.url(), home + "ui-kit/button-group");
  const mode = sections.getByRole("button", { name: "Toggle light and dark" });
  await mode.click();
  await page.locator("html.dark").waitFor();
  await mode.click();
  await sections.getByRole("button", { name: "Theming panel" }).click();
  await page.getByRole("button", { name: "Close the theming panel" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await sidebar.waitFor();
  await docs.click();
  assert.equal(page.url(), base + "docs.html");
  assert.deepEqual(await topics.locator("a").allTextContents(), [
    "Overview",
    "Intro",
    "Reading list",
    "Routing",
    "Keyed rows",
    "Composition",
    "Compiler",
    "Node.js",
    "Rust + Wasm",
    "Data flow",
  ]);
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
  await docs.click();
  await topics.getByRole("link", { name: "Intro" }).click();
  assert.equal(page.url(), base + "intro.html");
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await docs.click();
  await topics.getByRole("link", { name: "Data flow" }).click();
  assert.equal(page.url(), base + "modules.html");
  await page.locator("#identity a").click();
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
  for (const path of pages) {
    const url = base + path.replace(/index\.html$/, "");
    const response = await page.goto(url);
    assert.equal(response?.status(), 200, url);
    if (path !== "modules.html") {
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
            .locator("header.site .site-row nav a[aria-current=page]")
            .count(),
          1,
          url,
        );
    }
    for (const width of [320, 390, 739, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        url,
      );
    }
  }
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
  const data = JSON.parse((await page.locator("#steps-data").textContent())!);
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
  await page.locator('.learning-path a[href="frontend.html"]').click();
  await page.locator('.article a[href="compiler/keys/index.html"]').click();
  await page.locator("#scrub").waitFor();
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await docs.click();
  await topics.getByRole("link", { name: "Composition" }).click();
  await page.locator("#route .level").first().waitFor();
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await page.locator('header a[href="../guide.html"]').click();
  await page.locator(".lessons").waitFor();
  const suffix = "/books/time/notes?sort=newest#setting";
  await page.goto(base + "guide/routing" + suffix);
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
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
  assert.deepEqual(errors, []);
  console.log(
    "Published pages, mobile layouts, patch output, flow controls and nested navigation passed.",
  );
} finally {
  await browser.close();
  await server?.close();
  rmSync(outDir, { recursive: true, force: true });
}
