import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { build } from "vite";
import { pavlus } from "@pavlus/client/vite";

const dir = resolve(import.meta.dirname, "../extension");
const result = await build({
  configFile: false,
  plugins: [pavlus()],
  // Only the inspected fixture opts into development observations.
  define: { "import.meta.env.DEV": "true", "import.meta.env.PROD": "false" },
  publicDir: false,
  logLevel: "silent",
  build: {
    write: false,
    lib: {
      entry: resolve(import.meta.dirname, "fixture.ts"),
      formats: ["iife"],
      name: "testApp",
    },
  },
});
const fixture = result[0].output.find((x) => x.type === "chunk").code;
const server = createServer((req, res) => {
  if (req.url === "/fixture.js")
    return res
      .writeHead(200, { "Content-Type": "text/javascript" })
      .end(fixture);
  res
    .writeHead(200, { "Content-Type": "text/html" })
    .end('<button>Increment</button><script src="/fixture.js"></script>');
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
let ctx, panel;
const errors = [];
try {
  ctx = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  ctx.setDefaultTimeout(7500);
  const worker =
    ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  const url =
    "chrome-extension://" + new URL(worker.url()).hostname + "/panel.html";
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.bringToFront();
  await page.click("button");
  const tab = await worker.evaluate(
    async () => (await chrome.tabs.query({ active: true }))[0].id,
  );
  panel = await ctx.newPage();
  panel.on("pageerror", (error) => errors.push(String(error)));
  // Invalid SVG paths are reported to the console, not as JS exceptions.
  panel.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const click = (name) =>
    panel.getByRole("button", { name, exact: true }).click();
  const expectText = async (selector, needle) =>
    panel.locator(selector).filter({ hasText: needle }).first().waitFor();
  const count = async (n) =>
    page.waitForFunction((value) => window.readCount() === value, n);
  const entry = panel.locator(".rows .entry");
  await panel.goto(url + "?tab=" + tab);
  await expectText(".status", "Live");
  await expectText(".rows .entry", "counter.paint");
  await page.click("button");
  await entry.nth(3).waitFor();
  await count(2);
  await entry.nth(2).click();
  await click("counter");
  await click("Playground");
  const lab = page.locator("dialog");
  await lab.getByText("Run message").click();
  assert.equal(
    JSON.parse(await lab.getByLabel("Local state").inputValue()).count,
    2,
  );
  await lab.getByText("Run message").click();
  assert.equal(
    JSON.parse(await lab.getByLabel("Local state").inputValue()).count,
    3,
  );
  await count(2);
  await lab.getByLabel("Close Playground").click();
  await lab.waitFor({ state: "detached" });
  const field = panel.locator(".stateReads button.stateField");
  await expectText(".stateReads .writeOrigin", "#1 counter.increment");
  await field.click();
  const history = panel.locator(".writeHistory");
  const active = panel.locator(".cause-node.current.on-flow");
  await expectText(".writeHistory", "counter.count");
  await click("Generate test");
  await expectText(".testDialog", "increment");
  assert.equal(await panel.locator("#testModule").inputValue(), "./counter.ts");
  await click("Cancel");
  assert.equal(await panel.locator(".testDialog").count(), 0);
  assert.match(await history.innerText(), /0 → 1/);
  assert.equal(await active.getAttribute("aria-label"), "Effect store.set");
  assert.equal(await panel.locator(".cause-node.off-flow").count(), 3);
  await click("Next write");
  assert.match(await history.innerText(), /1 → 2/);
  assert.ok(await panel.getByLabel("Next write").isDisabled());
  await click("Previous write");
  assert.match(await history.innerText(), /0 → 1/);
  await count(2);
  await panel.keyboard.press("Escape");
  await click("Store");
  await panel
    .locator(".dataView .codeLine")
    .filter({ hasText: "count:" })
    .click();
  await expectText(".writeHistory", "#3 counter.increment");
  assert.match(await history.innerText(), /1 → 2/);
  await click("Flow");
  console.log(
    "ok - field links, highlighted writer, previous/next writes and live Store snapshot",
  );
  await entry.nth(3).click();
  await click("Why?");
  await expectText(".chain button", "counter.increment");
  await panel.locator(".chain button").click();
  await expectText(".summary", "Store");
  await click("counter");
  await expectText(".summary", "Counter");
  await click("Follow live");
  await expectText(".entry.chosen", "counter.paint");
  await panel.locator("nav").getByRole("button", { name: "Store" }).click();
  await expectText(".dataView", "count");
  await click("Undo");
  await count(1);
  await click("Redo");
  await count(2);
  await click("Time travel");
  await expectText(".sideTitle .count", "2");
  await entry.first().click();
  await count(1);
  await entry.nth(1).and(panel.locator(".pending")).waitFor();
  await entry.nth(1).click();
  await count(2);
  await expectText(".sideTitle .count", "2");
  await click("Rescan");
  await expectText(".status", "Live");
  await entry.nth(5).waitFor();
  console.log(
    "ok - live extension, early replay, batches, Why, store undo/redo and rescan",
  );
  await click("Export trace");
  const download = panel.waitForEvent("download");
  await click("Download JSON");
  const file = await (await download).path();
  const raw = await readFile(file, "utf8");
  assert.ok(!raw.includes("hidden-test-token"));
  assert.ok(raw.includes("[redacted]"));
  const picker = panel.waitForEvent("filechooser");
  await click("Open trace");
  await (await picker).setFiles(file);
  await expectText(".status", "Offline");
  await entry.nth(2).click();
  await panel.locator(".stateChanges button.stateField").click();
  await expectText(".writeHistory", "#3 counter.increment");
  assert.equal(await active.getAttribute("aria-label"), "Effect store.set");
  await click("Exit isolation");
  await click("Causality");
  await entry.nth(1).click();
  await click("Zoom in");
  const transform = () =>
    panel.locator("#diagram").evaluate((el) => el.style.transform);
  const originalView = await transform();
  const total = await panel.locator(".cause-node").count();
  assert.ok(total > 3);
  await click("Isolate flow");
  assert.equal(await entry.count(), 2);
  assert.equal(await panel.locator(".cause-node.on-flow").count(), 3);
  assert.equal(await panel.locator(".cause-node.off-flow").count(), total - 3);
  assert.equal(await transform(), originalView);
  await click("Exit isolation");
  assert.equal(await transform(), originalView);
  assert.equal(await panel.locator("#diagram .off-flow").count(), 0);
  await click("Causes");
  assert.deepEqual(
    await panel
      .locator(".cause-node")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      ),
    ["Message counter.increment", "Effect store.set", "Message counter.paint"],
  );
  assert.equal(
    await panel.getByRole("button", { name: "Pick element" }).count(),
    0,
  );
  await click("Full graph");
  await click("Fit diagram");
  const exportedNodes = JSON.parse(raw).record.steps.reduce(
    (count, step) => count + 1 + step.effects.length + Number(!!step.input),
    0,
  );
  assert.equal(await panel.locator(".cause-node").count(), exportedNodes);
  await click("Time travel");
  await click("Previous");
  await page.click("button");
  await count(3);
  await click("Flow");
  assert.equal(await entry.count(), 6);
  await click("Rescan");
  await expectText(".status", "Live");
  await entry.nth(7).waitFor();
  await page.reload();
  await page.click("button");
  await count(1);
  await panel.waitForFunction(
    () => document.querySelectorAll(".rows .entry").length === 2,
  );
  console.log(
    "ok - masked JSON export, isolated offline replay and reconnect on navigation",
  );
  await panel.goto(url);
  await expectText(".status", "Example");
  await expectText(".summary", "Card 7");
  assert.equal(await panel.locator("#diagram .node").count(), 8);
  // Chrome and Firefox can resize the extension at any point in a trace.
  // Verify the visible controls and graph, not just the responsive styles.
  const dock = async (width, height) => {
    await panel.setViewportSize({ width, height });
    // Let ResizeObserver refit even when both sizes use the same orientation.
    await panel.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await panel.waitForFunction(() => {
      const svg = document.querySelector("#diagram svg");
      return svg.clientWidth > svg.clientHeight * 2;
    });
    const dimensions = await panel.evaluate(() => {
      const bounds = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const within = (a, b) =>
        a.left >= b.left &&
        a.right <= b.right &&
        a.top >= b.top &&
        a.bottom <= b.bottom;
      const canvas = bounds("#canvas");
      const rows = bounds(".rows");
      const graph = Array.from(
        document.querySelectorAll("#diagram .node"),
        (node) => node.getBoundingClientRect(),
      );
      return {
        canvasHeight: canvas.height,
        toolbar: bounds(".tools").bottom <= canvas.top,
        preview: graph.every((box) => within(box, canvas)),
        visibleRows: [...document.querySelectorAll(".rows .entry")].filter(
          (row) => within(row.getBoundingClientRect(), rows),
        ).length,
        clipped: [
          ...document.querySelectorAll(
            ".top,.layout,.chartHeader,.player,.transport,.messageTools",
          ),
        ].some((el) => el.scrollWidth > el.clientWidth + 1),
        scale: parseInt(document.querySelector(".scale").textContent, 10),
        right: bounds(".inspector").width,
      };
    });
    assert.ok(dimensions.canvasHeight >= height - 95);
    assert.ok(
      dimensions.toolbar && dimensions.preview && !dimensions.clipped,
      JSON.stringify(dimensions),
    );
    assert.ok(
      dimensions.visibleRows >= Math.min(6, Math.floor((height - 95) / 23)),
    );
    assert.ok(dimensions.scale >= 65);
    assert.ok(dimensions.right > 0);
  };
  const fullPanel = panel.viewportSize();
  const original = await panel.locator(".scrub").inputValue();
  const playbackLayout = () =>
    panel.locator(".playerInfo, .transport button, .scrub").evaluateAll((els) =>
      els.map((el) => {
        const { x, width } = el.getBoundingClientRect();
        return { x, width };
      }),
    );
  await dock(1280, 320);
  const plugin = panel.locator('g[data-move-plugin="client:store"]');
  const group = panel.locator('g[data-move-plugin="rail:client"]');
  const before = await plugin.boundingBox();
  for (const handle of [plugin, group]) {
    const bounds = await handle.boundingBox();
    const x = bounds.x + bounds.width / 2,
      y = bounds.y + bounds.height / 2;
    await panel.mouse.move(x, y);
    await panel.mouse.down();
    await panel.mouse.move(x + 24, y + 5, { steps: 5 });
    await panel.mouse.up();
  }
  assert.ok(Math.abs((await plugin.boundingBox()).x - before.x - 48) < 1);
  await click("Fit diagram");
  assert.ok(Math.abs((await plugin.boundingBox()).x - before.x) < 1);
  const initialLayout = await playbackLayout();
  await expectText(".inspected", "Card 7");
  await panel
    .locator(".inspector .code")
    .first()
    .getByText("Wireframes", { exact: false })
    .waitFor();
  await click("Next step");
  await expectText(".phase", "Bubble");
  assert.deepEqual(await playbackLayout(), initialLayout);
  await panel.locator(".scrub").press("End");
  await expectText(".playerInfo", "42 / 42");
  assert.deepEqual(await playbackLayout(), initialLayout);
  await panel.locator(".scrub").fill(String(Number(original) + 1));
  await dock(1024, 240);
  await expectText(".phase", "Bubble");
  assert.equal(
    Number(await panel.locator(".scrub").inputValue()),
    Number(original) + 1,
  );
  await panel.locator("#diagram .node").filter({ hasText: "Card 8" }).click();
  await expectText(".inspected", "Card 8");
  await click("Toggle inspector");
  await panel.locator(".inspector").waitFor({ state: "hidden" });
  await click("Toggle inspector");
  await panel.setViewportSize(fullPanel);
  await panel.waitForFunction(() => {
    const svg = document.querySelector("#diagram svg");
    return svg.clientWidth < 2 * svg.clientHeight;
  });
  await expectText(".summary", "Card 8");
  await expectText(".phase", "Bubble");
  console.log(
    "ok - bottom dock reflow, message rows, inspector, node selection and cursor",
  );
  await click("Previous step");
  await expectText(".phase", "Capture");
  await panel.getByLabel("Playback speed").selectOption("4");
  await click("Play");
  await panel.waitForFunction(
    () => Number(document.querySelector(".scrub").value) >= 5,
  );
  await click("Pause");
  await click("Zoom in");
  await click("Fit diagram");
  await panel.locator(".entry[title='board.card.7.paint']").click();
  await click("Why?");
  assert.deepEqual(await panel.locator(".chain button b").allTextContents(), [
    "board.card.7.saved",
    "board.card.7.save",
  ]);
  await click("Open causality graph");
  await click("Causes");
  assert.equal(await panel.locator(".cause-node").count(), 6);
  await click("Input http.response");
  await expectText(".summary", "http.response");
  await click("What next?");
  await click("Effect dom.update");
  await click("Show in flow");
  await expectText(".playerInfo", "dom.update");
  await click("Console");
  const save = panel.locator(".entry.fx[title='http.request']").first();
  await save.hover();
  await panel
    .getByRole("button", { name: "Isolate http.request", exact: true })
    .first()
    .click();
  assert.deepEqual(
    await panel
      .locator(".cause-node.on-flow")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label"))),
    [
      "Message board.card.7.save",
      "Effect http.request",
      "Input http.response",
      "Message board.card.7.saved",
      "Effect store.merge",
      "Message board.card.7.paint",
      "Effect dom.update",
    ],
  );
  assert.equal(await entry.count(), 3);
  await click("Full graph");
  await click("Console");
  await panel.getByLabel("Filter by plugin").selectOption("http");
  assert.equal(await panel.locator(".rows .fx").count(), 2);
  await panel.getByLabel("Filter messages").fill("cards/7");
  await panel.waitForFunction(
    () => document.querySelectorAll(".rows .entry").length === 1,
  );
  await entry.first().click();
  await click("Show in flow");
  await expectText(".entry.chosen", "board.card.7.save");
  await expectText(".playerInfo", "http.request");
  await click("Application");
  await panel.locator(".treeRow [title='board.card.7']").click();
  await click("I/O");
  await expectText(".dataView", "http.request");
  await click("Show in flow");
  await expectText(".summary", "Card 7");
  await panel.setViewportSize({ width: 430, height: 680 });
  assert.ok(
    await panel.locator("#canvas").evaluate((el) => el.clientWidth > 400),
  );
  await click("Toggle messages");
  await entry.first().click();
  await click("Toggle inspector");
  await expectText(".inspector", "Input");
  await click("Toggle inspector");
  await panel.getByLabel("Flow step").press("End");
  await expectText(".playerInfo", "42 / 42");
  await panel.getByLabel("Flow step").press("Home");
  await expectText(".playerInfo", "1 / 42");
  await click("Fullscreen canvas");
  await panel.locator(".workspace.solo").waitFor();
  await click("Fullscreen canvas");
  await panel.locator(".workspace.solo").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "ok - example playback, causal links, filter, component tree and I/O",
  );
} catch (e) {
  console.error(
    errors,
    await panel
      ?.locator("body")
      .innerText({ timeout: 1000 })
      .then((s) => s.slice(0, 800))
      .catch(() => ""),
  );
  throw e;
} finally {
  await ctx?.close();
  server.close();
}
