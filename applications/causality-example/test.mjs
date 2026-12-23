import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const server = await serve(0, true);
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(4500);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.url);
  const panel = page.frameLocator("iframe");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const row = (name) => panel.locator(".entry[title='" + name + "']");
  const node = (kind, name) =>
    panel.locator(".cause-node[aria-label='" + kind + " " + name + "']");
  const graph = panel.locator(".cause-node");
  await row("connected").waitFor();
  await page.click("#edit");
  await row("hint").waitFor();
  assert.equal(await page.inputValue("#name"), "Field One");
  const reads = panel.locator(".stateReads");
  const writes = panel.locator(".stateChanges");
  await row("loaded").click();
  await reads.getByText("name", { exact: true }).waitFor();
  assert.match(await reads.innerText(), /"Field One"/);
  assert.equal(await writes.locator(".writeGroup").count(), 2);
  assert.match(
    await writes.innerText(),
    /category\s*""\s*→\s*"35 mm film camera"/,
  );
  assert.match(await writes.innerText(), /dom.mount\s*Unchanged/);
  await writes.getByText(/store.merge/).click();
  await panel
    .locator(".cause-node.current[aria-label='Effect store.merge']")
    .waitFor();
  assert.equal(await reads.count(), 0);
  assert.equal(await writes.locator(".writeGroup").count(), 1);
  assert.match(await writes.innerText(), /draft\s*""\s*→\s*"Field One"/);
  const labels = () =>
    panel
      .locator(".cause-node.on-flow")
      .evaluateAll((ns) => ns.map((n) => n.getAttribute("aria-label")));
  const geometry = () =>
    panel.locator("#diagram").evaluate((layer) => ({
      camera: layer.style.transform,
      viewBox: layer.querySelector("svg").getAttribute("viewBox"),
      cards: Array.from(layer.querySelectorAll(".cause-node"), (n) => [
        n.getAttribute("aria-label"),
        n.querySelector("rect").getAttribute("x"),
        n.querySelector("rect").getAttribute("y"),
      ]),
      connections: Array.from(layer.querySelectorAll("path"), (p) =>
        p.getAttribute("d"),
      ).sort(),
    }));
  await button("Fit diagram").click();
  const before = await geometry();
  const existing = await graph.elementHandles();
  const search = panel.getByLabel("Filter messages");
  await search.fill("editor.mounted");
  await row("editor.mounted").hover();
  await button("Isolate editor.mounted").click();
  const path = [
    "Message init",
    "Effect dom.mount",
    "Input dom.click",
    "Message edit",
    "Effect http.request",
    "Input http.response",
    "Message loaded",
    "Effect dom.mount",
    "Message editor.mounted",
    "Effect time.setTimeout",
    "Input time.timeout",
    "Message hint",
    "Effect store.merge",
    "Message paint",
    "Effect dom.update",
  ];
  assert.deepEqual(await labels(), path);
  assert.deepEqual(await geometry(), before);
  for (const card of existing)
    assert.ok(await card.evaluate((n) => n.isConnected));
  assert.equal(
    await panel.locator(".on-flow.cause-edge, .on-flow.registration").count(),
    path.length - 1,
  );
  assert.equal(
    await panel.locator(".cause-node.off-flow").count(),
    existing.length - path.length,
  );
  for (const selector of [".cause-node", ".cause-edge"]) {
    assert.equal(
      await panel
        .locator(selector + ".off-flow")
        .first()
        .evaluate((n) => getComputedStyle(n).opacity),
      "0.3",
    );
    assert.equal(
      await panel
        .locator(selector + ".on-flow")
        .first()
        .evaluate((n) => getComputedStyle(n).opacity),
      "1",
    );
  }
  assert.deepEqual(await panel.locator(".rows .entry b").allTextContents(), [
    "init",
    "edit",
    "loaded",
    "editor.mounted",
    "hint",
    "paint",
  ]);
  assert.equal(await panel.locator(".registration").count(), 1);
  await node("Message", "loaded").click();
  assert.deepEqual(
    await labels(),
    path,
    "inspecting an earlier message keeps the full path",
  );
  assert.match(await panel.locator(".relations").innerText(), /http.response/);
  assert.doesNotMatch(
    await panel.locator(".stateChanges").innerText(),
    /store.merge/,
  );
  await node("Message", "editor.mounted").click();
  const choice = panel.getByLabel("Continue with");
  assert.match(
    await choice.locator("option:checked").innerText(),
    /time.setTimeout/,
  );
  await choice.selectOption({ index: 0 });
  assert.deepEqual(await labels(), [...path.slice(0, 9), "Effect dom.focus"]);
  await choice.selectOption({ index: 1 });
  assert.deepEqual(await labels(), path);
  assert.deepEqual(await geometry(), before);
  await node("Effect", "dom.focus").click();
  assert.deepEqual(await labels(), [...path.slice(0, 9), "Effect dom.focus"]);
  assert.deepEqual(await geometry(), before);
  await page.fill("#name", "Temporary draft");
  await button("Exit isolation").click();
  assert.equal(await search.inputValue(), "editor.mounted");
  await search.fill("");
  await row("rename").waitFor();
  await button("Fit diagram").click();
  await node("Input", "dom.click").click();
  await button("Zoom in").click();
  const canvas = await panel.locator("#canvas").boundingBox();
  const zoomed = await geometry();
  await page.mouse.move(canvas.x + 32, canvas.y + 25);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 64, canvas.y + 41);
  await page.mouse.up();
  const panned = await geometry();
  assert.notEqual(panned.camera, zoomed.camera);
  await button("Isolate flow").click();
  assert.deepEqual(await geometry(), panned);
  assert.deepEqual(await labels(), path);
  assert.equal(
    await panel.locator(".cause-node.current").getAttribute("aria-label"),
    "Input dom.click",
  );
  await page.keyboard.press("Escape");
  await button("Exit isolation").waitFor({ state: "detached" });
  assert.deepEqual(await geometry(), panned);
  assert.equal(await panel.locator(".off-flow, .on-flow").count(), 0);
  await node("Effect", "ws.connect").waitFor({ state: "attached" });
  await row("editor.mounted").click();
  await button("Causes").click();
  const causesView = await geometry();
  await button("Isolate flow").click();
  assert.deepEqual(await geometry(), causesView);
  await node("Message", "loaded").click();
  assert.deepEqual(await geometry(), causesView);
  await button("Exit isolation").click();
  assert.deepEqual(await geometry(), causesView);
  assert.deepEqual(
    await graph.evaluateAll((ns) =>
      ns.map((n) => n.getAttribute("aria-label")),
    ),
    [
      "Message init",
      "Effect dom.mount",
      "Input dom.click",
      "Message edit",
      "Effect http.request",
      "Input http.response",
      "Message loaded",
      "Effect dom.mount",
      "Message editor.mounted",
    ],
  );
  assert.equal(await panel.locator(".registration").count(), 1);
  await node("Input", "dom.click").click();
  await panel
    .locator(".inspector .code")
    .getByText(/button#edit/)
    .first()
    .waitFor();
  await button("What next?").click();
  await node("Input", "time.timeout").waitFor({ state: "attached" });
  await node("Effect", "dom.focus").waitFor({ state: "attached" });
  assert.equal(await node("Message", "connected").count(), 0);
  await button("Full graph").click();
  await node("Message", "connected").waitFor({ state: "attached" });
  await button("Pick element").click();
  await page.click("#edit");
  await panel.locator(".relations").getByText("Created by").waitFor();
  assert.equal(
    await row("edit").count(),
    1,
    "picking should not run the app handler",
  );
  await panel.locator(".relations").getByText("click → edit").click();
  await panel
    .locator(".cause-node.current[aria-label='Effect dom.mount']")
    .waitFor();
  await page.fill("#name", "Field Two");
  await page.getByText("Save name").click();
  await page.getByRole("heading", { name: "Field Two" }).waitFor();
  await row("save").click();
  await reads.getByText("draft", { exact: true }).waitFor();
  assert.equal(
    await reads.locator(".stateField").count(),
    1,
    "the fallback name was never read",
  );
  assert.match(
    await writes.innerText(),
    /name\s*"Field One"\s*→\s*"Field Two"/,
  );
  await page.click("#edit");
  await page.fill("#name", "   ");
  await page.getByText("Save name").click();
  await row("save").nth(1).click();
  await reads.getByText("name", { exact: true }).waitFor();
  assert.equal(await reads.locator(".stateField").count(), 2);
  assert.match(await reads.innerText(), /"Field Two"/);
  await page.click("#restock");
  await page.getByText("13 in stock").waitFor();
  await row("stockChanged").click();
  await reads.getByText("No fields read").waitFor();
  assert.match(await writes.innerText(), /stock\s*12\s*→\s*13/);
  await button("Causes").click();
  await node("Input", "ws.message").waitFor({ state: "attached" });
  assert.equal(
    await node("Effect", "ws.send").count(),
    0,
    "do not infer a reply by time",
  );
  assert.equal(await node("Effect", "ws.subscribe").count(), 1);
  assert.equal(await panel.locator(".registration").count(), 1);
  await button("Why?").click();
  await panel.getByText("Show registration").click();
  await panel
    .locator(".cause-node.current[aria-label='Effect ws.subscribe']")
    .waitFor();
  await page.setViewportSize({ width: 980, height: 600 });
  await button("Full graph").click();
  await button("Fit diagram").click();
  assert.ok((await graph.count()) > 25);
  const production = await serve(0, false);
  try {
    await page.goto(production.url);
    await row("connected").waitFor();
    await page.click("#edit");
    await row("loaded").click();
    await page.locator("#name").waitFor();
    assert.equal(await reads.count(), 0);
    assert.equal(await writes.count(), 0);
    assert.equal(
      await page.evaluate(() =>
        window.__pavlusDebug[0].events.some(
          (s) =>
            s.visits?.some((v) => "reads" in v) ||
            s.effects?.some((e) => "changes" in e),
        ),
      ),
      false,
    );
  } finally {
    production.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "ok - live DOM, HTTP, timer, WebSocket, picker, causality, state reads, per-effect changes and production opt-out",
  );
} finally {
  await browser.close();
  server.close();
}
