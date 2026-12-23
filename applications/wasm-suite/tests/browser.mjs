// Run ./build.sh first. All writes below are isolated from the interactive demo.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { socketReload, hybridReload, lateChild, retryChild } from "./cache.mjs";
import slowNavigation from "./slow.mjs";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const dir = await mkdtemp(tmpdir() + "/pavlus-wasm-");
let server, browser, base;
async function start(port = "0", mode = "websocket") {
  server = spawn("./target/debug/pavlus-suite", [], {
    cwd,
    env: { ...process.env, PORT: port, PAVLUS_DATA: dir, PAVLUS_DELIVERY: mode },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const result = await Promise.race([once(server.stdout, "data"), once(server, "exit")]);
  assert.match(String(result[0]), /http:\/\/127\.0\.0\.1:\d+/);
  base = result[0].toString().trim().split(" ").at(-1);
}
async function stop() {
  if (!server || server.exitCode != null || server.signalCode != null) return;
  const exit = once(server, "exit");
  server.kill();
  await exit;
}
const errors = [];
const modules = [];
const frames = [];
const builtin = ["core.js", "session.js", "store.js", "dom.js", "events.js", "router.js"];
const thread = ["thread.js", "thread.wasm", "composer.js", "modules.js"];
const delivered = (start) => modules.slice(start).map((m) => m.name);
async function user(id) {
  const page = await browser.newPage();
  page.on("request", (r) => {
    if (r.url().startsWith(base) && r.resourceType() === "script")
      assert.equal(new URL(r.url()).pathname, "/live.js");
  });
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("websocket", (ws) => {
    let names = [];
    ws.on("framereceived", ({ payload }) => {
      if (Buffer.isBuffer(payload)) {
        assert.ok(names.length, "binary frame must have an announced name");
        modules.push({ name: names.shift(), payload });
      } else {
        assert.equal(names.length, 0, "assets precede the model");
        const frame = JSON.parse(payload);
        names = frame.load?.slice() ?? [];
        frames.push(frame);
      }
    });
  });
  await page.context().addCookies([{ url: base, name: "actor", value: String(id) }]);
  return page;
}
async function open(page, path, app) {
  const count = modules.length;
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200);
  await page.waitForSelector("html[data-status=live]");
  const view = app === "nodum" ? (path === "/" ? "feed" : "thread") : app;
  const expected =
    app === "nodum"
      ? path === "/"
        ? ["feed.js", "feed.wasm"]
        : thread
      : [
          "relay.js",
          app + ".wasm",
          ...(path === "/crm"
            ? ["board.js"]
            : path.startsWith("/orbit/messages/")
              ? ["composer.js"]
              : []),
        ];
  assert.deepEqual(delivered(count), [...builtin, ...expected]);
  const pins = JSON.parse(await page.locator("#modules").textContent());
  for (const { name, payload } of modules.slice(count)) {
    assert.equal(createHash("sha256").update(payload).digest("hex"), pins[name]);
  }
  const bytes = gunzipSync(modules.slice(count).find((m) => m.name === view + ".wasm").payload);
  assert.ok(bytes.equals(await readFile(cwd + "dist/" + view + ".wasm")));
  const mod = new WebAssembly.Module(bytes);
  const exports = WebAssembly.Module.exports(mod).map((x) => x.name);
  assert.ok(exports.includes("render") && exports.includes("diff"));
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
}
async function fields(page, values) {
  for (const [key, value] of Object.entries(values))
    await page.locator("main [name=" + key + "]").fill(value);
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const link = (p, name) => p.getByRole("link", { name, exact: true });
const text = (p, value) => p.getByText(value, { exact: true }).first().waitFor();
let a, b;
try {
  await start();
  browser = await chromium.launch();
  a = await user(1);
  b = await user(2);
  const sample = "/topic/6-why-does-my-input-lose-focus-after-i-sort-rows";
  await socketReload(browser, base + sample);
  await slowNavigation(browser, base, sample);
  // A bad module must leave the readable server document intact. No
  // app code, view or plugin should activate from an incomplete batch.
  const invalid = await browser.newPage();
  await invalid.addInitScript(() => {
    document.addEventListener("readystatechange", () => {
      if (document.readyState !== "interactive") return;
      const manifest = document.getElementById("modules");
      const pins = JSON.parse(manifest.textContent);
      pins["feed.js"] = "wrong";
      manifest.textContent = JSON.stringify(pins);
    });
  });
  await invalid.goto(base + "/");
  await invalid.waitForSelector("html[data-status=error]", { timeout: 5000 });
  assert.match(await invalid.locator("#notice").innerText(), /Reload/);
  assert.ok(await invalid.locator(".topiclist h2").count());
  await invalid.close();
  const crawl = await browser.newPage({ javaScriptEnabled: false });
  await crawl.goto(base + sample);
  assert.equal(await crawl.locator("article.message").count(), 4);
  assert.equal(await crawl.locator("link[rel=canonical]").getAttribute("href"), base + sample);
  assert.equal(
    JSON.parse(await crawl.locator("script[type='application/ld+json']").textContent()).comment
      .length,
    4,
  );
  assert.ok((await (await fetch(base + "/sitemap.xml")).text()).includes(sample));
  await crawl.close();

  // Capture the input before live.js gets a chance to adopt the SSR page.
  await a.addInitScript(() =>
    document.addEventListener("readystatechange", () => {
      if (document.readyState === "interactive")
        window.serverInput = document.querySelector(".search input");
    }),
  );
  await open(a, "/", "nodum");
  const boot = await fetch(base + "/live.js");
  assert.equal(boot.headers.get("content-encoding"), "gzip");
  const code = await boot.text();
  assert.doesNotMatch(code, /nodum|orbit|forge|crm|data-chat|data-deal|vote/);
  assert.ok(Number(boot.headers.get("content-length")) < 1800);
  const firstScripts = modules.filter((m) => m.name.endsWith(".js"));
  const firstBytes = firstScripts.reduce(
    (sum, m) => sum + m.payload.length,
    Number(boot.headers.get("content-length")),
  );
  assert.ok(firstBytes < 6144, "keep initial compressed JavaScript under 6 KiB");
  console.log(
    "Bootstrap bytes (gzip)",
    boot.headers.get("content-length"),
    "raw",
    Buffer.byteLength(code),
  );
  console.log(
    "First screen",
    modules.map((m) => [m.name, m.payload.length]),
  );
  assert.ok(await a.evaluate(() => window.serverInput === document.querySelector(".search input")));
  const feedCount = modules.length;
  await a.locator(".rail .btn").click();
  await a.waitForURL(/\/new$/);
  assert.deepEqual(delivered(feedCount), ["ask.js", "ask.wasm"]);
  const askCount = modules.length;
  await fields(a, { title: "   ", tag: "test", body: "test" });
  await button(a, "Publish topic").click();
  assert.equal(
    await a.locator("main [name=title]").evaluate((el) => el === document.activeElement),
    true,
  );
  await fields(a, {
    title: "Где хранить историю?",
    tag: "пример",
    body: "How do we keep <script> text?",
    context: "Browser & Rust",
    attempt: "Previously tried a local cache",
  });
  await button(a, "Publish topic").click();
  await a.waitForURL(/\/topic\//);
  assert.deepEqual(delivered(askCount), thread);
  console.log(
    "Added on navigation",
    modules.slice(feedCount).map((m) => [m.name, m.payload.length]),
  );
  const topic = new URL(a.url()).pathname;
  await a.goBack();
  await a.locator("main [name=title]").waitFor();
  await a.goForward();
  await a.locator(".composer").waitFor();
  assert.deepEqual(delivered(askCount), thread, "history reuses cached modules");
  await open(b, topic, "nodum");
  assert.equal(await b.locator(".question script").count(), 0);
  await text(b, "Previously tried a local cache");
  const draft = await a.locator(".composer textarea").elementHandle();
  await draft.fill("Keep my unsent draft");
  await b.locator(".composer textarea").fill("Persist the origin in archivalindex");
  await text(a, "Mira Lane typing…");
  await b.locator(".composer textarea").press("Enter");
  await text(a, "Persist the origin in archivalindex");
  assert.equal(await draft.inputValue(), "Keep my unsent draft");
  assert.ok(await draft.evaluate((el) => el.isConnected && document.activeElement === el));
  assert.equal(await button(b, "Mark solution").count(), 0);
  await button(a, "Mark solution").click();
  await b.locator(".accepted").waitFor();
  await button(a, "Reply").click();
  await text(a, "Replying to Mira Lane");
  assert.ok(await draft.evaluate((el) => document.activeElement === el));
  assert.equal(await draft.inputValue(), "Keep my unsent draft");
  await draft.press("Enter");
  await b.locator(".message .quote").waitFor();
  assert.ok(
    frames.some((f) =>
      f.changes?.splice.some(
        ([name, from, count, items]) =>
          name === "replies" && from === 1 && count === 0 && items.length === 1,
      ),
    ),
  );
  assert.equal(
    await b.locator(".message .quote").getAttribute("href"),
    await b.locator(".accepted .timestamp").getAttribute("href"),
  );
  const download = a.waitForEvent("download");
  await a.locator("a[download]").click();
  const file = await download;
  const report = await readFile(await file.path(), "utf8");
  assert.ok(
    report.includes("Accepted solution") &&
      report.includes("Mira Lane") &&
      report.includes("In reply to " + base),
  );
  assert.ok(report.includes("Previously tried a local cache"));
  await a.locator(".question .bare").click();
  await text(a, "★ Saved");
  const revisit = modules.length;
  await a.locator(".rail a[href='/saved']").click();
  await a.locator(".topiclist h2 a").filter({ hasText: "Где хранить историю?" }).click();
  await a.locator(".composer").waitFor();
  assert.equal(modules.length, revisit, "revisiting a screen reuses its modules");
  await a.locator(".composer textarea").fill("Back in the discussion");
  await a.locator(".composer textarea").press("Enter");
  await text(b, "Back in the discussion");
  assert.equal(await b.locator(".message").count(), 3);
  await a.locator(".search input").fill("archivalindex");
  await a.locator(".search input").press("Enter");
  const match = a.locator(".excerpt");
  await match.waitFor();
  assert.match(await match.getAttribute("href"), /#reply-\d+$/);
  await match.click();
  await a.locator("article:target").waitFor();
  await a.locator(".rail a[href='/saved']").click();
  await text(a, "Где хранить историю?");
  console.log(
    "Nodum passed SSR, hydration, Unicode, live replies, draft identity, solution and full-text links",
  );

  await open(a, "/orbit", "orbit");
  await open(b, "/orbit", "orbit");
  await a.locator("form.stack textarea").fill("Our first photo");
  await a.locator("select").selectOption("lake");
  await button(a, "Publish").click();
  await text(b, "Our first photo");
  const post = b.locator(".post").first();
  await post.locator(".actions .soft").click();
  await text(a, "♥ 1");
  await post.locator("input").fill("Hello from Mira");
  await post.locator("form button").click();
  await text(a, "Hello from Mira");
  const beforeChat = modules.length;
  await a.locator("a.person[href='/orbit/messages/2']").click();
  await a.waitForURL(/\/orbit\/messages\/2$/);
  assert.deepEqual(delivered(beforeChat), ["composer.js"], "add a plugin to a running view");
  await open(b, "/orbit/messages/1", "orbit");
  await fields(a, { body: "Direct message example" });
  await a.locator(".composer textarea").press("Enter");
  await text(b, "Direct message example");
  assert.ok(
    !(await (await fetch(base + "/orbit/messages/3")).text()).includes("Direct message example"),
  );
  console.log("Orbit passed publishing, reactions, comments and direct messages");

  await open(a, "/crm", "crm");
  await open(b, "/crm", "crm");
  await a.locator("a[href='/crm/new']").click();
  await fields(a, {
    title: "Satellite pilot",
    company: "Field",
    contact: "Dana",
    email: "dana@example.org",
    amount: "12345",
  });
  await button(a, "Create deal").click();
  await text(a, "$ 12,345");
  await text(b, "Satellite pilot");
  await b.bringToFront();
  const dealBox = await b.locator(".deal").filter({ hasText: "Satellite pilot" }).boundingBox();
  const laneBox = await b.locator("[data-stage=Won]").boundingBox();
  await b.mouse.move(dealBox.x + 12, dealBox.y + 12);
  await b.mouse.down();
  await b.mouse.move(laneBox.x + 15, laneBox.y + 15, { steps: 10 });
  await b.mouse.up();
  await text(a, "New → Won");
  await a.locator("select[name=kind]").selectOption("task");
  await fields(a, { body: "Schedule kickoff" });
  await button(a, "Add").click();
  await button(a, "Complete").click();
  await a.locator(".done").waitFor();
  await link(b, "Tasks").click();
  await text(b, "Schedule kickoff");
  console.log("Pipeline passed deal creation, drag and drop, activity and tasks");

  await open(a, "/forge", "forge");
  await link(a, "Edit file").click();
  await fields(a, { content: "# Harbor\n\nOn the coast.\n", title: "Describe the harbor" });
  await a.locator(".stack button").click();
  await a.waitForURL(/\/forge\/merges\/\d+/);
  assert.match(await a.locator("pre.source").innerText(), /\+On the coast/);
  await button(a, "Merge").click();
  await text(a, "Merged");
  assert.equal(
    execFileSync("git", ["--git-dir=" + dir + "/harbor.git", "show", "main:README.md"], {
      encoding: "utf8",
    }),
    "# Harbor\n\nOn the coast.\n",
  );
  await link(a, "Issues").click();
  await link(a, "New issue").click();
  await fields(a, { title: "Test issue", body: "Describe a case" });
  await button(a, "Create issue").click();
  await button(a, "Close issue").click();
  await text(a, "Closed");
  console.log("Forge passed real Git commit, diff, merge and issue lifecycle");

  await a.setViewportSize({ width: 390, height: 810 });
  for (const [path, app] of [
    ["/", "nodum"],
    [sample, "nodum"],
    ["/orbit", "orbit"],
    ["/crm", "crm"],
    ["/forge", "forge"],
  ]) {
    await open(a, path, app);
    assert.ok(
      await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      path + " overflows",
    );
  }
  assert.deepEqual(errors, []);
  await b.close();
  await open(a, topic, "nodum");
  const input = await a.locator(".composer textarea").elementHandle();
  await input.fill("Keep across reconnect");
  const downloads = modules.length;
  const port = new URL(base).port;
  await stop();
  await a.waitForSelector("html[data-status=offline]");
  await start(port);
  await a.waitForSelector("html[data-status=live]");
  assert.ok(await input.evaluate((el) => el.isConnected && el.value === "Keep across reconnect"));
  assert.equal(modules.length, downloads);
  await input.press("Enter");
  await text(a, "Keep across reconnect");
  await a.close();
  const results = await (await fetch(base + "/?q=archivalindex")).text();
  assert.ok(results.includes("Matching reply") && results.includes("#reply-"));
  assert.match(await (await fetch(base + topic)).text(), /Solution by Mira Lane/);
  console.log(
    "Mobile widths, module reuse on reconnect and server restart with persisted search and answer passed",
  );
  await stop();
  await start("0", "hybrid");
  await hybridReload(browser, base, sample);
  await lateChild(browser, base, sample);
  await retryChild(browser, base, sample);
} catch (error) {
  console.error(
    a?.url(),
    b?.url(),
    errors,
    await a
      ?.locator("#notice")
      .textContent()
      .catch(() => null),
  );
  throw error;
} finally {
  await browser?.close();
  await stop();
  await rm(dir, { recursive: true, force: true });
}
