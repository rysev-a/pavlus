import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// Hold real Rust responses at the socket boundary. No mocks of the runtime,
// module bytes or application. A gate releases only after the user leaves.
export default async function slowNavigation(browser, base, topic) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [],
    downloads = [],
    requests = [];
  const sizes = new Map();
  let gate;
  function hold(file, ordered) {
    const { promise, resolve } = Promise.withResolvers();
    gate = { file, ordered, resolve, packets: [] };
    return async () => {
      const timeout = AbortSignal.timeout(5000);
      await Promise.race([
        promise,
        new Promise((_, reject) =>
          timeout.addEventListener("abort", () => reject(Error("Never received " + file))),
        ),
      ]);
    };
  }
  function release() {
    const { socket, packets } = gate;
    gate = null;
    for (const packet of packets) socket.send(packet);
  }
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await page.routeWebSocket("**/live", (socket) => {
    const server = socket.connectToServer();
    let names = [];
    socket.onMessage((data) => {
      requests.push(JSON.parse(data));
      server.send(data);
    });
    server.onMessage((data) => {
      const frame = typeof data === "string" ? JSON.parse(data) : null;
      if (Buffer.isBuffer(data)) sizes.set(names.shift(), data.length);
      if (frame?.load) {
        names = frame.load.slice();
        downloads.push(...frame.load);
        if (gate && frame.load.includes(gate.file)) {
          gate.socket = socket;
          gate.holding = true;
        }
      }
      if (!gate?.holding) return socket.send(data);
      gate.packets.push(data);
      if (frame?.child || frame?.screen) {
        gate.resolve();
        // FIFO models a slow link. A delayed child batch models a server
        // completing a background load independently of page updates.
        if (!gate.ordered) gate.holding = false;
      }
    });
  });
  const click = (href) =>
    page
      .locator("a[href='" + href + "']")
      .first()
      .click();
  const preview = page.getByRole("button", { name: /^Preview/ });
  try {
    await page.goto(base + "/");
    await page.waitForSelector("html[data-status=live]");
    await page.evaluate(() => {
      window.insertions = [];
      new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) {
            if (node.nodeType !== 1) continue;
            for (const selector of ["dialog", "form.composer"])
              if (node.matches(selector) || node.querySelector(selector))
                window.insertions.push(selector);
          }
      }).observe(document.body, { subtree: true, childList: true });
    });
    const length = await page.evaluate(() => history.length);
    const thread = hold("thread.wasm", true);
    await click(topic);
    await thread();
    await click("/saved");
    await delay(1000);
    assert.deepEqual(
      requests.filter((r) => r.id === "navigate").map((r) => r.nav),
      [1, 2],
    );
    release();
    await page.waitForURL(base + "/saved");
    assert.equal(await page.evaluate(() => history.length), length + 1);
    assert.deepEqual(
      await page.evaluate(() => window.insertions),
      [],
      "abandoned thread never mounted",
    );
    await page.goBack();
    await page.waitForURL(base + "/");
    await click(topic);
    await page.waitForURL(base + topic);
    assert.equal(downloads.filter((name) => name === "thread.wasm").length, 1);
    assert.ok(
      !downloads.includes("preview.js") &&
        !downloads.includes("preview.wasm") &&
        !downloads.includes("panel.js"),
    );

    const draft = page.locator("form.composer textarea");
    await draft.fill("The first visit");
    const child = hold("preview.wasm", false);
    await preview.click();
    await child();
    assert.ok(await preview.isDisabled());
    await click("/");
    await page.waitForURL(base + "/");
    assert.equal(await page.locator(".composer").count(), 0);
    // Revisit the same URL with a fresh lifetime before its old child arrives.
    await click(topic);
    await page.waitForURL(base + topic);
    await draft.fill("Current <script> draft");
    await delay(1000);
    release();
    // A real server update acts as a barrier behind the released bytes.
    await page.locator(".question button").click();
    await page.getByText("★ Saved", { exact: true }).waitFor();
    assert.equal(await page.locator("dialog").count(), 0);
    assert.deepEqual(await page.evaluate(() => window.insertions), [
      "form.composer",
      "form.composer",
    ]);
    assert.ok(await preview.isEnabled());
    assert.equal(await draft.inputValue(), "Current <script> draft");
    await preview.click();
    const dialog = page.getByRole("dialog", { name: "Reply preview" });
    await dialog.waitFor();
    assert.equal(await dialog.locator(".prose").innerText(), "Current <script> draft");
    assert.equal(await dialog.locator("script").count(), 0);
    assert.equal(await dialog.locator("small").innerText(), "3 words");
    await dialog.getByRole("button").click();
    await page.locator("dialog").waitFor({ state: "detached" });
    assert.ok(await draft.evaluate((el) => document.activeElement === el));
    assert.equal(await draft.inputValue(), "Current <script> draft");
    await preview.click();
    await dialog.waitFor();
    await page.goBack();
    await page.waitForURL(base + "/");
    assert.equal(await page.locator("dialog").count(), 0);
    const assets = ["preview.js", "preview.wasm", "panel.js"];
    for (const file of assets) assert.equal(downloads.filter((f) => f === file).length, 1);
    console.log(
      "Preview bytes (gzip)",
      assets.map((file) => [file, sizes.get(file)]),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Slow WebSocket passed: skipped obsolete screen, left and revisited before child arrived, no stale mount, reused code",
    );
  } finally {
    await page.close();
  }
}
