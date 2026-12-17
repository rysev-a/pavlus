import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const live = (page) => page.waitForSelector("html[data-status=live]");
const preview = (page) => page.getByRole("button", { name: /^Preview/ }).click();
const dialog = (page) => page.getByRole("dialog", { name: "Reply preview" });

function resources(page) {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((r) => r.name.includes("/pavlus-assets/"))
      .map((r) => ({
        url: r.name,
        file: r.name.split("/").pop().slice(65),
        body: r.encodedBodySize,
        transfer: r.transferSize,
      }))
      .sort((a, b) => a.file.localeCompare(b.file)),
  );
}

export async function socketReload(browser, url) {
  const page = await browser.newPage();
  const batches = [];
  page.setDefaultTimeout(6000);
  page.on("websocket", (socket) => {
    const bytes = {};
    let names = [];
    batches.push(bytes);
    socket.on("framereceived", ({ payload }) => {
      if (Buffer.isBuffer(payload)) bytes[names.shift()] = payload.length;
      else names = JSON.parse(payload).load ?? [];
    });
  });
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    else await page.goto(url);
    await live(page);
    const bytes = batches.at(-1);
    assert.equal(Object.keys(bytes).length, 10);
    await preview(page);
    await dialog(page).waitFor();
    assert.equal(Object.keys(bytes).length, 13);
    const sizes = { js: 0, wasm: 0 };
    for (const [file, count] of Object.entries(bytes)) sizes[file.split(".").pop()] += count;
    console.log("WebSocket thread and preview binary bytes", reload ? "reload" : "cold", sizes);
  }
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0], batches[1]);
  await page.close();
}

// This context has no interception. Playwright routing disables the HTTP cache.
export async function hybridReload(browser, base, topic) {
  const page = await browser.newPage();
  const errors = [],
    frames = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      assert.equal(typeof payload, "string", "hybrid sockets carry only JSON");
      frames.push(JSON.parse(payload));
    }),
  );
  async function visit(reload) {
    if (reload) await page.reload();
    else await page.goto(base + topic);
    await live(page);
    const first = await resources(page);
    assert.deepEqual(
      first.map((r) => r.file),
      [
        "boot.js",
        "composer.js",
        "core.js",
        "dom.js",
        "events.js",
        "modules.js",
        "router.js",
        "session.js",
        "store.js",
        "thread.js",
        "thread.wasm",
      ],
    );
    await page.locator("form.composer textarea").fill("Cache test");
    for (let i = 0; i < 2; ++i) {
      await preview(page);
      await dialog(page).waitFor();
      assert.equal(await dialog(page).locator(".prose").innerText(), "Cache test");
      await dialog(page).getByRole("button").click();
      await page.locator("dialog").waitFor({ state: "detached" });
    }
    const all = await resources(page);
    const lazy = all.filter((r) => !first.some((f) => f.file === r.file));
    assert.deepEqual(
      lazy.map((r) => r.file),
      ["panel.js", "preview.js", "preview.wasm"],
    );
    assert.equal(all.length, first.length + lazy.length);
    for (const [phase, files] of [
      ["thread", first],
      ["preview", lazy],
    ]) {
      console.log(
        "Hybrid",
        phase,
        reload ? "reload" : "cold",
        Object.fromEntries(
          ["js", "wasm"].map((ext) => {
            const part = files.filter((r) => r.file.endsWith("." + ext));
            return [
              ext,
              {
                body: part.reduce((a, r) => a + r.body, 0),
                transfer: part.reduce((a, r) => a + r.transfer, 0),
              },
            ];
          }),
        ),
      );
    }
    return all;
  }
  const cold = await visit(false);
  const warm = await visit(true);
  for (const [i, r] of cold.entries()) {
    assert.ok(r.body > 0 && r.transfer > 0, r.file);
    assert.equal(warm[i].url, r.url);
    assert.equal(warm[i].transfer, 0, "expected cached " + r.file);
    const res = await fetch(r.url);
    assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.equal(
      res.headers.get("content-type"),
      r.file.endsWith(".js") ? "text/javascript" : "application/wasm",
    );
    assert.equal(res.headers.get("content-encoding"), "gzip");
    const sha = createHash("sha256")
      .update(new Uint8Array(await res.arrayBuffer()))
      .digest("hex");
    assert.ok(r.url.endsWith("/" + sha + "-" + r.file));
  }
  assert.equal((await fetch(base + "/pavlus-assets/thread.js")).status, 404);
  assert.ok(frames.some((f) => f.child?.app === "preview.js"));
  assert.ok(frames.every((f) => !f.load));
  await page.locator(".question button").click();
  await page.waitForFunction(() =>
    document.querySelector(".question button").textContent.includes("Saved"),
  );
  await page.locator("a.back").click();
  await page.waitForURL(base + "/");
  assert.deepEqual(
    (await resources(page)).filter((r) => !warm.some((f) => f.file === r.file)).map((r) => r.file),
    ["feed.js", "feed.wasm"],
  );
  assert.deepEqual(errors, []);
  await page.close();
}

export async function lateChild(browser, base, topic) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const gate = Promise.withResolvers();
  await page.route("**/*-preview.wasm", async (route) => {
    await gate.promise;
    await route.continue();
  });
  await page.goto(base + topic);
  await live(page);
  const held = page.waitForRequest("**/*-preview.wasm");
  await preview(page);
  await held;
  await page.locator("a.back").click();
  await page.waitForURL(base + "/");
  await page
    .locator('a[href="' + topic + '"]')
    .first()
    .click();
  await page.waitForURL(base + topic);
  const loaded = page.waitForResponse("**/*-preview.wasm");
  gate.resolve();
  await (await loaded).finished();
  await page.waitForTimeout(300);
  assert.equal(await page.locator("dialog").count(), 0);
  await preview(page);
  await dialog(page).waitFor();
  assert.equal((await resources(page)).filter((r) => r.file === "preview.wasm").length, 1);
  await page.close();
  console.log("Hybrid navigation passed while preview.wasm was still loading");
}

// Corrupt a real lazy response once. A failed ticket must leave the parent
// interactive and a subsequent click must request the missing file again.
export async function retryChild(browser, base, topic) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const attempts = [];
  await page.route("**/*-preview.js", (route) => {
    attempts.push(route.request().url());
    if (attempts.length > 1) return route.continue();
    return route.fulfill({
      contentType: "text/javascript",
      body: "window.corrupt = true; export default () => [];",
    });
  });
  await page.goto(base + topic);
  await live(page);
  await preview(page);
  await page.getByText("Preview unavailable. Try again.").waitFor();
  assert.equal(await page.evaluate(() => window.corrupt), undefined);
  assert.equal(await page.locator("dialog").count(), 0);
  await preview(page);
  await dialog(page).waitFor();
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], attempts[1]);
  await page.close();
  console.log("Hybrid rejected corrupt code and retried the child successfully");
}
