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
  await page
    .locator("header.site .section-links a.on")
    .getByText("Data flow")
    .waitFor();
  const packet = page.locator("#packet");
  const timeline = page.getByRole("slider", { name: "Scenario step" });
  const picker = page.locator("#traceCall");
  const inspector = page.locator("#callPanel");
  const { calls, locations, payloads } = JSON.parse(
    (await page.textContent("#callData"))!,
  );
  const highlighted = () =>
    page.evaluate(() => {
      const ranges = CSS.highlights.get("callsite");
      return ranges && [...ranges].map((r) => r.toString()).join("");
    });
  const run = page.getByRole("button", { name: "Play", exact: true });
  const speed = page.getByRole("slider", { name: "Animation speed" });
  const data = page.locator(".jsonPanels code");
  const activeFile = page.locator("#fileTree button.active.selected");
  const activeLine = page.locator("#sourceCode .line.active");
  const framework = page.locator("#framework button[data-call]");
  const selectedBlock = page.locator("#framework button[aria-current=step]");
  const scene = page.locator("#scene");
  const frontend = page.locator("#clientFramework");
  const backend = page.locator("#serverFramework");
  const assertTimeline = async () => {
    assert.equal(await page.locator("#rail button").count(), 1);
    assert.equal(await timeline.getAttribute("min"), "1");
    assert.equal(await timeline.getAttribute("max"), String(calls.length));
    assert.equal(await timeline.getAttribute("step"), "1");
    const [rail, ...controls] = await page.evaluate(() =>
      ["rail", "run", "runtimeSteps", "activeStep"].map((id) =>
        document.getElementById(id)!.getBoundingClientRect().toJSON(),
      ),
    );
    for (const rect of controls) {
      assert.ok(
        rect.width > 0 &&
          rect.left >= rail.left &&
          rect.right <= rail.right &&
          rect.top >= rail.top &&
          rect.bottom <= rail.bottom,
        "Playback controls must fit at " + page.viewportSize()!.width + "px",
      );
    }
  };
  const track = page.locator(".timelineTrack");
  const seek = async (value: number) => {
    const rect = await track.boundingBox();
    assert.ok(rect);
    await page.mouse.click(
      rect.x + ((value - 1) / (calls.length - 1)) * rect.width,
      rect.y + rect.height / 2,
    );
    assert.equal(await timeline.inputValue(), String(value));
  };
  const assertColumns = async () => {
    const [browser, rail, client, files, node, db, server, api] =
      await page.evaluate(() =>
        [
          "#web .frame",
          "#rail",
          "#clientFramework",
          "#imports .folderPane:first-of-type",
          "#node .frame",
          "#db .frame",
          "#serverFramework",
          "#imports .folderPane:last-of-type",
        ].map((selector) =>
          document.querySelector(selector)!.getBoundingClientRect().toJSON(),
        ),
      );
    assert.ok(Math.abs(rail.left - browser.left) < 1);
    assert.ok(Math.abs(rail.right - Math.max(node.right, db.right)) < 1);
    for (const layer of [client, files]) {
      assert.ok(Math.abs(layer.left - browser.left) < 1);
      assert.ok(Math.abs(layer.right - browser.right) < 1);
    }
    assert.ok(rail.bottom < browser.top && browser.bottom < client.top);
    if (server.top === client.top) {
      assert.ok(Math.abs(browser.top - node.top) < 1);
      assert.ok(Math.abs(browser.bottom - db.bottom) < 1);
    }
    for (const layer of [server, api]) {
      assert.ok(Math.abs(layer.left - Math.min(node.left, db.left)) < 1);
      assert.ok(Math.abs(layer.right - Math.max(node.right, db.right)) < 1);
    }
    assert.ok(
      await page
        .locator("#rail")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
  };
  const assertLayers = async () => {
    await page.click("#sceneFit");
    await page.clock.runFor(64);
    const bounds = await page.evaluate(() =>
      ["hud", "rail", "machines", "framework", "imports", "sources"].map(
        (id) => {
          const { top, bottom, height } = document
            .getElementById(id)!
            .getBoundingClientRect();
          return { top, bottom, height };
        },
      ),
    );
    for (const [i, layer] of bounds.entries()) {
      assert.ok(layer.height > 0);
      if (i) assert.ok(layer.top >= bounds[i - 1].bottom - 1);
    }
    await assertColumns();
    const canvas = await scene.boundingBox();
    const panel = await inspector.boundingBox();
    const editor = await page.locator("#sources").boundingBox();
    assert.ok(canvas && panel && editor);
    assert.ok(panel.y + panel.height <= editor.y + 1);
    if (page.viewportSize()!.width > 720) {
      assert.ok(panel.x >= canvas.x + canvas.width - 1);
      assert.ok(panel.y >= bounds[0].bottom);
    } else assert.ok(panel.y >= canvas.y + canvas.height - 1);
  };
  assert.equal(
    await page
      .locator(
        "footer,#playTrace,#callPlay,#prev,#next,#browse,#watch,#map,#views,#callSteps,#inspectCall,#callDialog,#closeDialog",
      )
      .count(),
    0,
  );
  const shortcuts = ["01", "05", "23", "25", "29", "45", "48"];
  assert.equal(await timeline.inputValue(), "1");
  assert.deepEqual(
    await page.locator("#links .badge").allTextContents(),
    shortcuts,
  );
  const preview = page.locator(".sourcePreview.current");
  assert.equal(await page.locator(".fileCard [data-first] code").count(), 15);
  assert.equal(await speed.inputValue(), "1");
  assert.equal(await page.textContent("#speedValue"), "1×");
  assert.equal(await page.textContent("#uiAction"), "Load projects");
  assert.equal(await picker.locator("option").count(), 48);
  assert.equal(await page.locator("#sceneWorld #rail").count(), 1);
  assert.equal(await page.locator("#player .controls #full").count(), 1);
  assert.equal(await page.locator("#sceneWorld #imports .fileCard").count(), 9);
  assert.equal(await page.locator("#sceneWorld .link .badge").count(), 7);
  const assertControls = async () => {
    assert.ok(
      await page.evaluate(() => {
        const elements = [
          ...document.querySelectorAll<HTMLElement>("#hud > *"),
        ];
        return elements.every((el) => {
          const rect = el.getBoundingClientRect();
          return (
            rect.left >= 0 &&
            rect.right <= innerWidth + 0.1 &&
            rect.top >= 0 &&
            [...el.querySelectorAll("button,input,output")].every(
              (btn) => btn.getBoundingClientRect().right <= innerWidth + 0.1,
            ) &&
            elements.every((other) => {
              if (other === el) return true;
              const r = other.getBoundingClientRect();
              return (
                rect.right <= r.left ||
                rect.left >= r.right ||
                rect.bottom <= r.top ||
                rect.top >= r.bottom
              );
            })
          );
        });
      }),
      "floating controls must fit at width " + page.viewportSize()!.width,
    );
  };
  await assertControls();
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
  await assertTimeline();
  await assertLayers();
  await page.click("#sceneScale");
  assert.ok(await inspector.isVisible());
  assert.equal(await highlighted(), "@click=load");
  const positions = () =>
    page.evaluate(() =>
      [
        ["#packet", "#links .wire", "#machines .base"],
        [
          "#frameworkPacket",
          "#framework path.inStage",
          "#framework :is(.application,.core,.plugin)",
        ],
        ["#filePacket", "#imports .hit", ".fileCard"],
      ].map(([sel, wires, blocks]) => {
        const dot = document.querySelector(sel)!;
        const rect = dot.getBoundingClientRect();
        const x = rect.x + rect.width / 2,
          y = rect.y + rect.height / 2;
        const style = getComputedStyle(dot);
        const opacity =
          style.visibility === "hidden" ? 0 : Number(style.opacity);
        const onWire =
          opacity > 0 &&
          [...document.querySelectorAll<SVGPathElement>(wires)].some((path) => {
            const local = new DOMPoint(x, y).matrixTransform(
              path.getScreenCTM()!.inverse(),
            );
            return path.isPointInStroke(local);
          });
        const inside =
          opacity > 0 &&
          [...document.querySelectorAll(blocks)].some((el) => {
            const r = el.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
          });
        return { x, y, opacity, onWire, inside };
      }),
    );
  const lights = () =>
    page
      .locator("#machines .activity")
      .evaluateAll((icons) =>
        icons.map((icon) => Number(getComputedStyle(icon).opacity)),
      );
  const handoffs = [
    [1, 8, 23, 25, 32, 47],
    [
      1, 3, 6, 7, 8, 9, 14, 15, 19, 21, 25, 27, 28, 30, 31, 32, 33, 34, 37, 38,
      41, 42, 46, 47,
    ],
    [1, 3, 8, 14, 15, 16, 29, 30, 31, 32, 46, 47],
  ];
  await run.click();
  await page.clock.runFor(32);
  const visited = new Set<number>();
  for (let i = 0; i < calls.length; i++) {
    const { name, file, line } = locations[i];
    assert.equal(await timeline.inputValue(), String(i + 1));
    assert.equal(
      await timeline.getAttribute("aria-valuetext"),
      i + 1 + " of 48 · " + name,
    );
    assert.equal(await page.textContent("#stepName"), name);
    assert.equal(await page.textContent("#counter"), i + 1 + " / 48");
    const block = Number(await selectedBlock.getAttribute("data-call"));
    visited.add(block);
    assert.ok(
      await selectedBlock.evaluate(
        (btn, n) =>
          [
            btn.getAttribute("data-call"),
            ...(btn.getAttribute("data-related")?.split(" ") ?? []),
          ].includes(String(n)),
        i + 1,
      ),
    );
    const side = i >= 8 && i < 32 ? backend : frontend;
    assert.equal(
      await side.locator(".currentCall").textContent(),
      String(i + 1).padStart(2, "0") + " " + name,
    );
    assert.equal(await activeFile.getAttribute("title"), file);
    assert.equal(await page.textContent("#openedFile"), file);
    assert.equal(await picker.inputValue(), String(i));
    assert.equal(await highlighted(), calls[i][0]);
    assert.equal(await activeLine.locator(".tk-com").count(), 0);
    assert.equal(await preview.locator(".active i").innerText(), String(line));
    assert.ok(
      await preview
        .locator(".active")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
      "Code preview clipped at " + name,
    );
    assert.ok(
      (await preview.locator(".active").innerText()).includes(calls[i][0]),
    );
    assert.equal(await page.locator(".fileCard [aria-current]").count(), 1);
    assert.equal(await page.locator("#resultState").isVisible(), i === 47);
    assert.deepEqual(
      (await data.allTextContents()).map((s) => JSON.parse(s)),
      [
        payloads[i ? calls[i - 1][3] : "click"][1],
        calls[i][2],
        payloads[calls[i][3]][1],
      ],
    );
    assert.ok(await inspector.locator(".tk-key").count());
    if (i === 0) assert.ok(await inspector.locator(".tk-str").count());
    if (i === 23) assert.ok(await inspector.locator(".tk-num").count());
    if (i === 13)
      assert.match(
        await activeLine.locator(".tk-str").first().innerText(),
        /GET \/projects/,
      );
    if (i === 28) {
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
    // Sample both sides of each transfer. Two framework calls relay
    // through the core, so at the exact midpoint the marker is hidden.
    const start = await positions();
    await page.clock.runFor(112);
    const rising = await positions();
    await page.clock.runFor(304);
    const outgoing = await positions();
    const glow = await lights();
    await page.clock.runFor(304);
    const incoming = await positions();
    const step = i + 1;
    for (const [j, point] of outgoing.entries()) {
      const message = "Layer " + (j + 1) + " at step " + step;
      if (!handoffs[j].includes(step)) {
        for (const sample of [start, rising, outgoing, incoming])
          assert.equal(sample[j].opacity, 0, message);
        continue;
      }
      assert.ok(
        start[j].opacity < 0.2 && start[j].opacity < rising[j].opacity,
        message,
      );
      assert.ok(point.opacity > 0.95 && incoming[j].opacity > 0.95, message);
      for (const sample of [outgoing, incoming]) {
        assert.ok(
          sample[j].onWire && !sample[j].inside,
          message + " must follow a connector outside the blocks",
        );
      }
      assert.ok(
        Math.hypot(point.x - incoming[j].x, point.y - incoming[j].y) > 0.5,
        message + " must move",
      );
    }
    const icon = [2, 9, 24].indexOf(step);
    if (icon !== -1) {
      assert.ok(glow[icon] > 0.9);
      assert.ok(glow.every((value, j) => j === icon || value === 0));
      assert.ok((await lights())[icon] < glow[icon]);
    }
    if (i === 7 || i === 31)
      assert.equal(
        await page
          .locator("#framework .bridge path.inStage")
          .getAttribute("data-wire"),
        i === 7 ? "get" : "json",
      );
    if (step === 8 || step === 32) {
      for (const [j, point] of outgoing.entries()) {
        assert.ok(
          step === 8 ? point.x < incoming[j].x : point.x > incoming[j].x,
          "All layers must follow the HTTP direction",
        );
      }
    }
    if (i === 23 || i === 28) {
      assert.ok(
        (await page.innerText(".fileCard [aria-current]")).startsWith(
          i === 23 ? "SQL" : "http.json()",
        ),
      );
    }
    await page.clock.runFor(304);
    const falling = await positions();
    await page.clock.runFor(128);
    const end = await positions();
    for (const [j, point] of end.entries()) {
      assert.ok(point.opacity < 0.1);
      if (handoffs[j].includes(step))
        assert.ok(falling[j].opacity > point.opacity);
      else assert.equal(falling[j].opacity, 0);
      if (step === 1)
        assert.ok(
          rising[j].opacity > 0.25 &&
            rising[j].opacity < 0.75 &&
            falling[j].opacity > 0.25 &&
            falling[j].opacity < 0.75,
        );
    }
    await page.clock.runFor(48);
  }
  assert.equal(visited.size, await framework.count());
  assert.deepEqual(await page.locator("#resultState text").allTextContents(), [
    "Flow Studio",
    "Visual Builder",
  ]);
  assert.ok(await page.locator("#resultState").isVisible());
  assert.equal(await page.locator(".packet:visible").count(), 0);
  await run.click();
  await page.clock.runFor(1728);
  await page.keyboard.press("Space");
  const stopped = await positions();
  const frozen = await lights();
  assert.ok(frozen[0] > 0.9);
  await page.clock.runFor(1500);
  assert.deepEqual(await positions(), stopped);
  assert.deepEqual(await lights(), frozen);
  // Scrub a playing trace in both directions. The slider owns its pointer,
  // even when dragged across other calls on the zoomable canvas.
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  await run.click();
  await page.clock.runFor(192);
  assert.ok(await pause.isVisible());
  const bar = await track.boundingBox();
  assert.ok(bar);
  const xForCall = (step: number) => bar.x + (bar.width * (step - 1)) / 47;
  const y = bar.y + bar.height / 2;
  await page.mouse.move(xForCall(2), y);
  await page.mouse.down();
  for (const step of [24, 41, 7]) {
    await page.mouse.move(xForCall(step), y, { steps: 5 });
    assert.equal(await timeline.inputValue(), String(step));
    assert.equal(await picker.inputValue(), String(step - 1));
    assert.equal(await highlighted(), calls[step - 1][0]);
  }
  await page.mouse.up();
  assert.deepEqual(await track.boundingBox(), bar);
  await page.clock.runFor(1408);
  assert.equal(await timeline.inputValue(), "7");
  await timeline.press("ArrowRight");
  assert.equal(await timeline.inputValue(), "8");
  await timeline.press("ArrowLeft");
  await run.click();
  await page.clock.runFor(1296);
  await pause.click();
  assert.equal(await timeline.inputValue(), "8");
  await page.clock.runFor(1440);
  assert.equal(await timeline.inputValue(), "8");
  for (const [i, call] of shortcuts.entries()) {
    await seek(Number(call));
    assert.equal(await inspector.locator("code:visible").count(), 3);
    for (const text of await data.allTextContents()) JSON.parse(text);
    assert.equal(Number(await picker.inputValue()) + 1, Number(call));
    await seek(2);
    await page.locator("#links .link .badge").nth(i).click();
    assert.equal(await timeline.inputValue(), String(Number(call)));
  }
  for (const block of await framework.all()) {
    await block.click();
    const call = Number(await block.getAttribute("data-call"));
    assert.equal(await block.getAttribute("aria-current"), "step");
    assert.equal(Number(await picker.inputValue()) + 1, call);
    assert.ok(await activeLine.isVisible());
    if (call === 45)
      assert.equal(
        await activeFile.getAttribute("title"),
        "compiled-templates/projects.pavlus.js",
      );
  }
  await timeline.press("End");
  await page.click("#full");
  await page.waitForSelector("#full[aria-pressed=true]");
  assert.ok(await inspector.isVisible());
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
  await assertColumns();
  const originalPane = await frontend.boundingBox();
  assert.ok(originalPane);
  const icon = await page.locator("#engine .base").boundingBox();
  assert.ok(icon);
  await page.mouse.move(icon.x + 40, icon.y + 40);
  await page.mouse.down();
  await page.mouse.move(icon.x + 110, icon.y + 50);
  await page.mouse.up();
  assert.equal(await timeline.inputValue(), "48");
  const moved = await page.locator("#engine .base").boundingBox();
  assert.ok(
    moved &&
      Math.abs(moved.x + moved.width / 2 - icon.x - icon.width / 2 - 70) < 1,
  );
  const movedPane = await frontend.boundingBox();
  assert.ok(movedPane && Math.abs(movedPane.x - originalPane.x - 70) < 1);
  await assertColumns();
  await page.locator("#sceneScale").click();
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
  assert.equal(await timeline.inputValue(), "48");
  await page.click("#sceneScale");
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
        enlarged.y +
          enlarged.height / 2 -
          (viewport.y +
            viewport.height +
            (await page
              .locator("#hud")
              .evaluate((el) => el.getBoundingClientRect().bottom + 6))) /
            2,
      ) < 1,
    );
    await zoom.click();
    assert.equal(await page.textContent("#sceneScale"), "100%");
  }
  await seek(8);
  await frontend.locator("h2 button").click();
  // The step panel moves out of view when zoomed into a framework.
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await backend.locator("h2 button").getAttribute("aria-pressed"),
    "true",
  );
  await page.click("#sceneFit");

  // The docked panel retains all individual calls and their source positions.
  let handoff: unknown = { type: "click", target: "Load projects" };
  for (let i = 0; i < 48; i++) {
    await picker.selectOption(String(i));
    assert.equal(await timeline.inputValue(), String(i + 1));
    const { file, line } = locations[i];
    assert.equal(await activeFile.getAttribute("title"), file);
    assert.equal(await activeLine.locator("i").innerText(), String(line));
    assert.ok((await activeLine.innerText()).includes(calls[i][0]));
    assert.equal(await highlighted(), calls[i][0]);
    if (i === 44)
      assert.match(await activeLine.innerText(), /nodes: projectNodes/);
    const [input, context, out] = (await data.allTextContents()).map((s) =>
      JSON.parse(s),
    );
    assert.deepEqual(input, handoff);
    assert.ok(Object.keys(context).length);
    handoff = out;
  }
  assert.deepEqual(handoff, {
    visibleProjects: ["Flow Studio", "Visual Builder"],
  });
  await page.click("#focusImports");
  assert.equal(
    await page.getAttribute("#focusImports", "aria-pressed"),
    "true",
  );
  const edges = page.locator("#imports .edge");
  assert.equal(await edges.count(), 7);
  for (const box of await page.locator(".sourcePreview").all()) {
    await box.click();
    assert.equal(
      await activeLine.locator("i").innerText(),
      await box.locator(".active i").innerText(),
    );
    assert.ok(
      (await page.textContent("#openedFile"))?.endsWith(
        (await box.getAttribute("title"))!.split(" · ")[0],
      ),
    );
  }
  for (const edge of await edges.all()) {
    const from = await edge.getAttribute("data-from");
    const to = await edge.getAttribute("data-to");
    // A diagonal curve's bounding box centre can miss its stroke.
    const point = await edge
      .locator(".curve")
      .evaluate((path: SVGPathElement) => {
        const p = path
          .getPointAtLength(path.getTotalLength() / 2)
          .matrixTransform(path.getScreenCTM()!);
        return { x: p.x, y: p.y };
      });
    await page.mouse.click(point.x, point.y);
    assert.equal(await page.textContent("#openedFile"), from);
    assert.ok(
      (await activeLine.innerText()).includes("./" + to!.split("/").pop()),
    );
    assert.ok(await edge.evaluate((el) => el.classList.contains("connected")));
  }
  for (const symbol of await page.locator(".fileCard [data-first]").all()) {
    await symbol.click();
    const snippet = await symbol.locator("code").textContent();
    const body = await page.locator("#sourceCode .line").evaluateAll(
      (lines, range) =>
        lines
          .slice(range[0] - 1, range[1])
          .map((line) =>
            line.textContent!.slice(
              line.firstElementChild!.textContent!.length,
            ),
          )
          .join(""),
      [
        Number(await symbol.getAttribute("data-first")),
        Number(await symbol.getAttribute("data-last")),
      ],
    );
    assert.ok(
      snippet && body.replace(/\s/g, "").includes(snippet.replace(/\s/g, "")),
    );
    assert.equal(await symbol.getAttribute("aria-current"), "location");
    assert.equal(
      await activeLine.locator("i").innerText(),
      await symbol.getAttribute("data-first"),
    );
    assert.equal(
      await page.getAttribute(".fileCard.selected", "data-file"),
      await page.textContent("#openedFile"),
    );
  }
  await page.click('#fileTree button[title$="schema.sql"]');
  assert.match(await page.innerText("#sourceCode"), /CREATE TABLE/);
  await page.click("#focusImports");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await timeline.inputValue(), "47");
  await speed.press("Home");
  assert.equal(await page.textContent("#speedValue"), "0.25×");
  await speed.press("ArrowRight");
  assert.equal(await speed.getAttribute("aria-valuetext"), "0.5×");
  assert.equal(await timeline.inputValue(), "47");
  await timeline.press("Home");
  // Half speed for 1200ms and 4× for 150ms add up to one 1200ms step.
  await run.click();
  await page.clock.runFor(1200);
  const midway = await positions();
  await speed.press("End");
  assert.deepEqual(await positions(), midway);
  assert.equal(await page.textContent("#speedValue"), "4×");
  await page.clock.runFor(96);
  assert.equal(await timeline.inputValue(), "1");
  await page.clock.runFor(96);
  assert.equal(await timeline.inputValue(), "2");
  await picker.selectOption("6");
  await page.clock.runFor(1600);
  assert.equal(await timeline.inputValue(), "7");
  assert.equal(await picker.inputValue(), "6");
  await page.goto(url + "#imports");
  await page.reload();
  await page.clock.runFor(100);
  assert.equal(
    await page.getAttribute("#focusImports", "aria-pressed"),
    "true",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [1440, 900],
    [1230, 760],
    [1017, 985],
    [953, 985],
    [901, 985],
    [900, 985],
    [851, 985],
    [781, 768],
    [980, 800],
    [740, 768],
    [640, 800],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await page.clock.runFor(120);
    await assertControls();
    await assertTimeline();
    await assertLayers();
    if (width <= 540) {
      for (const [j, tab] of (
        await page.locator("#dataTabs button").all()
      ).entries()) {
        await tab.click();
        assert.ok(await data.nth(j).isVisible());
        assert.equal(await inspector.locator("code:visible").count(), 1);
      }
    } else assert.equal(await inspector.locator("code:visible").count(), 3);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    await page.click("#sceneScale");
    for (const step of [1, 6, 8, 9, 14, 24, 25, 32, 33, 48]) {
      await seek(step);
      const block = await selectedBlock.boundingBox();
      assert.ok(block && block.x >= 0 && block.x + block.width <= width);
    }
    assert.ok(
      await page
        .locator(".fileCard button")
        .evaluateAll((items) =>
          items.every((btn) => btn.scrollWidth <= btn.clientWidth + 1),
        ),
      "file labels must fit at " + width,
    );
    await page.click("#focusImports");
    const graph = await page.locator("#imports").boundingBox();
    const canvas = await scene.boundingBox();
    assert.ok(
      graph &&
        canvas &&
        graph.y + graph.height <= canvas.y + canvas.height &&
        graph.x >= 0,
    );
    await page.click("#apiRequest .endpoint");
    assert.equal(await timeline.inputValue(), "14");
    assert.match(await page.innerText("#openedFile"), /backend\/routes\.ts$/);
    assert.match(await activeLine.innerText(), /GET \/projects/);
    assert.equal(await page.locator("#apiBridge.active").count(), 1);
  }
  await page.click("#sceneScale");
  await timeline.press("Home");
  await run.click();
  await page.clock.runFor(160);
  assert.equal(await page.locator(".packet:visible").count(), 0);
  const reduced = await packet.getAttribute("transform");
  assert.equal(await page.getAttribute("#motion", "aria-pressed"), "false");
  await page.clock.runFor(160);
  assert.equal(await packet.getAttribute("transform"), reduced);
  // Changing motion preferences and folding the canvas must preserve the
  // active step and keep the packet on the HTTP wire as its shape changes.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForSelector("#motion[aria-pressed=true]");
  await page.clock.runFor(8688);
  await page.keyboard.press("Space");
  for (const width of [320, 953]) {
    await page.setViewportSize({ width, height: 985 });
    await page.clock.runFor(64);
    await assertLayers();
    assert.equal(await timeline.inputValue(), "8");
    assert.equal(await page.locator(".packet:visible").count(), 3);
    for (const point of await positions())
      assert.ok(point.onWire && !point.inside);
    const file = (await positions())[2];
    const onBridge = await page
      .locator("#apiRequest .curve")
      .evaluate((path: SVGPathElement, point) => {
        const local = new DOMPoint(point.x, point.y).matrixTransform(
          path.getScreenCTM()!.inverse(),
        );
        return path.isPointInStroke(local);
      }, file);
    assert.ok(onBridge, "file marker follows the HTTP wire at " + width);
  }
  // The viewer can opt into this animation without changing OS settings.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForSelector("#motion[aria-pressed=false]");
  assert.equal(await page.locator(".packet:visible").count(), 0);
  await page.click("#motion");
  assert.equal(await page.locator(".packet:visible").count(), 3);
  await page.reload();
  await page.clock.runFor(64);
  assert.equal(await page.getAttribute("#motion", "aria-pressed"), "true");
  await page.click("#sceneScale");
  await run.click();
  await page.clock.runFor(640);
  assert.equal(await page.locator(".packet:visible").count(), 3);
  await page.click("#motion");
  assert.equal(await page.locator(".packet:visible").count(), 0);
  await page.clock.runFor(1104);
  assert.deepEqual(await lights(), [0, 0, 0]);
  assert.deepEqual(errors, []);
  console.log(
    "Canvas alignment, timeline scrubbing, wire fades, machine highlights, 7 imports, HTTP route, 23 framework actions, 48 playback steps and source previews, fullscreen and responsive layouts passed.",
  );
} finally {
  await browser.close();
}
