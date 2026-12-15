// Run after docs:build. Exercise the generated page offline and advance its
// animation clock deterministically, without waiting on the network or SQL.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = new URL("../modules.html", import.meta.url).href;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.goto(url);
  page.setDefaultTimeout(3000);
  const packet = page.locator("#packet");
  const stages = page.locator("#runtimeSteps button");
  const steps = page.locator("#callSteps button");
  const run = page.locator("#run");
  const data = page.locator(".jsonPanels code");
  const activeFile = page.locator("#fileTree button.active.selected");
  const activeLine = page.locator("#sourceCode .line.active");
  const framework = page.locator("#framework button[data-call]");
  const selectedBlock = page.locator("#framework button[aria-current=step]");
  const scene = page.locator("#scene");
  const frontend = page.locator("#clientFramework");
  const backend = page.locator("#serverFramework");
  const assertSquares = async () => {
    const buttons = page.locator(".stepList:visible button");
    const squares = await buttons.evaluateAll((items) =>
      items.map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return { x, y, width, height, label: item.textContent };
      }),
    );
    for (const [i, square] of squares.entries()) {
      assert.equal(square.label, String(i + 1).padStart(2, "0"));
      assert.equal(square.height, square.width);
      assert.equal(square.y, squares[0].y);
      if (i) assert.ok(square.x > squares[i - 1].x);
    }
  };
  const assertLayers = async () => {
    const bounds = await page.evaluate(() =>
      ["rail", "machines", "framework", "sources"].map((id) => {
        const { top, bottom, height } = document
          .getElementById(id)!
          .getBoundingClientRect();
        return { top, bottom, height };
      }),
    );
    for (const [i, layer] of bounds.entries()) {
      assert.ok(layer.height > 0);
      if (i) assert.ok(layer.top >= bounds[i - 1].bottom - 1);
    }
  };
  assert.equal(
    await page.locator("footer,#playTrace,#callPlay,#prev,#next").count(),
    0,
  );
  const firstCalls = ["01", "05", "14", "24", "29", "36", "44"];
  const files = [
    "projects.pavlus",
    "Projects.ts",
    "routes.ts",
    "projects.ts",
    "projects.ts",
    "Projects.ts",
    "Projects.ts",
  ];
  assert.equal(await stages.count(), firstCalls.length);
  assert.equal(await steps.count(), 48);
  assert.equal(await framework.count(), 23);
  for (const pane of [frontend, backend]) {
    assert.equal(await pane.locator(".application").count(), 1);
    assert.equal(await pane.locator(".core").count(), 1);
    assert.equal(await pane.locator(".plugins .plugin").count(), 3);
    assert.ok(
      await pane.evaluate((element) =>
        element
          .closest("#sceneWorld")
          ?.contains(document.getElementById("machines")),
      ),
    );
  }
  await assertSquares();
  await assertLayers();
  await run.click();
  for (let i = 0; i < firstCalls.length; i++) {
    assert.equal(await stages.nth(i).getAttribute("aria-current"), "step");
    assert.equal(
      await page.textContent("#stepName"),
      (await stages.nth(i).getAttribute("aria-label"))?.slice(3),
    );
    assert.equal(
      Number(await selectedBlock.getAttribute("data-call")),
      Number(firstCalls[i]),
    );
    assert.equal(
      await activeFile.getAttribute("title"),
      await page.textContent("#openedFile"),
    );
    assert.equal(
      (await activeFile.getAttribute("title"))?.split("/").pop(),
      files[i],
    );
    assert.ok((await activeLine.innerText()).trim());
    if (i === 2)
      assert.match(
        await activeLine.locator(".tk-str").first().innerText(),
        /GET \/projects/,
      );
    if (i === 4) {
      // The SQL string ends before the comma. The reply is TypeScript again.
      const sql = page
        .locator("#sourceCode .line")
        .filter({ hasText: "order by updated_at" });
      assert.equal(
        (await sql.locator(".tk-str").innerText()).trim(),
        "order by updated_at desc, id desc`",
      );
      assert.equal(await activeLine.locator(".tk-str").count(), 0);
      assert.equal(await activeLine.locator(".tk-kw").innerText(), "return");
      assert.equal(await activeLine.locator(".tk-num").innerText(), "200");
    }
    const start = await packet.getAttribute("transform");
    await page.clock.runFor(1616);
    assert.equal(await page.locator("#framework .moving").count(), 1);
    assert.ok((await page.locator("#framework .paths .inStage").count()) > 0);
    if (i < 6) assert.notEqual(await packet.getAttribute("transform"), start);
    await page.clock.runFor(1616);
  }
  assert.deepEqual(await page.locator("#resultState text").allTextContents(), [
    "Flow Studio",
    "Visual Builder",
  ]);
  assert.ok(await page.locator("#resultState").isVisible());
  await run.click();
  await page.clock.runFor(1200);
  await page.keyboard.press("Space");
  const stopped = await packet.getAttribute("transform");
  await page.clock.runFor(1500);
  assert.equal(await packet.getAttribute("transform"), stopped);
  for (const [i, call] of firstCalls.entries()) {
    await stages.nth(i).click();
    await page.click("#inspectCall");
    assert.equal(await data.count(), 3);
    for (const text of await data.allTextContents()) JSON.parse(text);
    await page.click("#closeDialog");
    await page.click("#browse");
    if (i === 0) await steps.first().click();
    assert.equal(await page.locator("article.current b").innerText(), call);
    await page.click("#watch");
    assert.equal(await stages.nth(i).getAttribute("aria-current"), "step");
  }
  for (const block of await framework.all()) {
    await block.click();
    const call = Number(await block.getAttribute("data-call"));
    assert.equal(await block.getAttribute("aria-current"), "step");
    const file = await activeFile.getAttribute("title");
    const line = await activeLine.locator("i").innerText();
    const values = await data.allTextContents();
    if (call === 45)
      assert.equal(file, "compiled-templates/projects.pavlus.js");
    await page.click("#browse");
    assert.equal(Number(await page.textContent("article.current b")), call);
    assert.equal(await page.textContent("article.current small"), file);
    assert.equal(await page.innerText("article.current .statement i"), line);
    assert.deepEqual(await data.allTextContents(), values);
    await page.click("#watch");
    assert.equal(await block.getAttribute("aria-current"), "step");
  }
  await stages.last().click();
  await page.click("#full");
  await page.waitForSelector("#full[aria-pressed=true]");
  assert.ok(
    await page.evaluate(
      () =>
        document.fullscreenElement?.id === "desk" ||
        document.querySelector("#desk.expanded") !== null,
    ),
  );
  assert.equal(
    await page.locator("#desk").evaluate((el) => el.clientHeight),
    720,
  );
  await page.click("#full");
  await page.waitForSelector("#full[aria-pressed=false]");
  await page.clock.runFor(64);
  // Drag over a clickable icon without changing the selected runtime stage.
  await page.locator("#sceneIn").click();
  assert.equal(await page.locator("#sceneScale").textContent(), "125%");
  const originalPane = await frontend.boundingBox();
  assert.ok(originalPane);
  const icon = await page.locator("#engine .base").boundingBox();
  assert.ok(icon);
  await page.mouse.move(icon.x + 40, icon.y + 40);
  await page.mouse.down();
  await page.mouse.move(icon.x + 110, icon.y + 50);
  await page.mouse.up();
  assert.equal(await stages.last().getAttribute("aria-current"), "step");
  const moved = await page.locator("#engine .base").boundingBox();
  assert.ok(
    moved &&
      Math.abs(moved.x + moved.width / 2 - icon.x - icon.width / 2 - 70) < 1,
  );
  const movedPane = await frontend.boundingBox();
  assert.ok(movedPane && Math.abs(movedPane.x - originalPane.x - 70) < 1);
  await page.locator("#sceneFit").click();
  assert.equal(await page.locator("#sceneScale").textContent(), "100%");
  // Both layers share one transform even when the drag starts on a function.
  const before = await page.locator("#machines").boundingBox();
  const start = await framework.first().boundingBox();
  const fittedPane = await frontend.boundingBox();
  assert.ok(before && start && fittedPane);
  assert.ok(Math.abs(originalPane.width / fittedPane.width - 1.25) < 0.01);
  assert.ok(Math.abs(fittedPane.width / 622 - before.width / 1360) < 0.01);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    start.x + start.width / 2 - 80,
    start.y + start.height / 2 - 40,
  );
  await page.mouse.up();
  const after = await page.locator("#machines").boundingBox();
  assert.ok(
    after &&
      Math.abs(after.x - before.x + 80) < 1 &&
      Math.abs(after.y - before.y + 40) < 1,
  );
  assert.equal(await stages.last().getAttribute("aria-current"), "step");
  await page.click("#sceneFit");
  for (const pane of [frontend, backend]) {
    const zoom = pane.locator("h2 button");
    const box = await pane.boundingBox();
    await zoom.click();
    const enlarged = await pane.boundingBox();
    const viewport = await scene.boundingBox();
    assert.ok(box && enlarged && viewport && enlarged.width > box.width);
    assert.ok(
      Math.abs(
        enlarged.x + enlarged.width / 2 - viewport.x - viewport.width / 2,
      ) < 1,
    );
    assert.ok(
      Math.abs(
        enlarged.y + enlarged.height / 2 - viewport.y - viewport.height / 2,
      ) < 1,
    );
    await zoom.click();
    assert.equal(await page.textContent("#sceneScale"), "100%");
  }
  await frontend.locator("h2 button").click();
  await stages.nth(2).click();
  assert.equal(
    await backend.locator("h2 button").getAttribute("aria-pressed"),
    "true",
  );
  await page.click("#sceneFit");

  await page.locator("#browse").click();
  await assertSquares();
  const marker = page.locator("#handoff");
  await page.locator("#speed").selectOption("4");
  await run.click();
  await page.clock.runFor(32);
  let handoff: unknown = { type: "click", target: "Load projects" };
  for (let i = 1; i <= 48; i++) {
    assert.equal(
      Number(await page.locator("article.current b").textContent()),
      i,
    );
    assert.equal(await page.locator("article.current .statement").count(), 1);
    if (i === 24) {
      const sql = await page
        .locator("article.current pre .tk-str")
        .allTextContents();
      assert.deepEqual(
        sql.map((line) => line.trim()),
        [
          "`select id, name, updated_at",
          "from projects",
          "order by updated_at desc, id desc`",
        ],
      );
    }
    if (i === 45)
      assert.match(await activeLine.innerText(), /nodes: projectNodes/);
    assert.equal(await steps.nth(i - 1).getAttribute("aria-current"), "step");
    assert.equal(
      await activeFile.getAttribute("title"),
      await page.textContent("article.current small"),
    );
    assert.equal(
      await activeLine.locator("i").innerText(),
      await page.innerText("article.current .statement i"),
    );
    assert.ok(
      (await activeLine.innerText())
        .trim()
        .endsWith(
          (await page.innerText("article.current .statement code")).trim(),
        ),
    );
    for (const selected of [activeFile, activeLine]) {
      assert.ok(
        await selected.evaluate((el) => {
          const area = el
            .closest("#fileTree,#sourceCode")!
            .getBoundingClientRect();
          const row = el.getBoundingClientRect();
          return row.top >= area.top - 1 && row.bottom <= area.bottom + 1;
        }),
      );
    }
    const [input, context, out] = (
      await page.locator(".jsonPanels code").allTextContents()
    ).map((s) => JSON.parse(s));
    assert.deepEqual(input, handoff);
    assert.ok(Object.keys(context).length);
    handoff = out;
    const before = await marker.getAttribute("style");
    await page.clock.runFor(400);
    if (i < 48) assert.notEqual(await marker.getAttribute("style"), before);
    await page.clock.runFor(256);
  }
  assert.deepEqual(handoff, {
    visibleProjects: ["Flow Studio", "Visual Builder"],
  });

  await run.click();
  await page.clock.runFor(160);
  await page.locator("#inspectCall").click();
  assert.ok(await page.locator("#callDialog").isVisible());
  await page.clock.runFor(1200);
  assert.equal(await page.locator("article.current b").textContent(), "01");
  await page.locator("#closeDialog").click();
  await steps.nth(23).click();
  await page.keyboard.press("Space");
  await page.click("#plus");
  await page.clock.runFor(1200);
  assert.equal(await page.textContent("article.current b"), "24");
  await page.click('#fileTree button[title$="schema.sql"]');
  assert.match(await page.innerText("#openedFile"), /schema.sql$/);
  assert.match(await page.innerText("#sourceCode"), /CREATE TABLE/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.textContent("article.current b"), "25");
  assert.equal(
    await activeFile.getAttribute("title"),
    await page.textContent("article.current small"),
  );
  await page.locator("#watch").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.clock.runFor(5000);
  assert.equal(await stages.first().getAttribute("aria-current"), "step");
  await assertSquares();
  await assertLayers();
  for (const stage of await stages.all()) {
    await stage.click();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    const block = await selectedBlock.boundingBox();
    assert.ok(block && block.x >= 0 && block.x + block.width <= 390);
  }
  await page.locator("#browse").click();
  for (const index of [0, 8, 23, 24, 32, 47]) {
    await steps.nth(index).click();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    const frame = await page.locator("article.current").boundingBox();
    assert.ok(frame && frame.x >= 0 && frame.x + frame.width <= 390);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
  await page.click("#watch");
  await assertLayers();
  assert.ok(
    await page
      .locator("#framework .functions")
      .evaluateAll((groups) =>
        groups.every(
          (group) => group.clientWidth <= group.parentElement!.clientWidth,
        ),
      ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Shared canvas, framework zoom, 23 call links, fullscreen, 48 handoffs, editor highlights, JSON and mobile layout passed.",
  );
} finally {
  await browser.close();
}
