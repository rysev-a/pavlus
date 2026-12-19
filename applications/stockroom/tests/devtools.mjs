// Run against the local Stockroom dev server. A rejected adjustment exercises
// the real save handler without changing inventory, even if the demo data varies.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { chromium } from "playwright";

const fixtures = [];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 980 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (route) => {
    if (route.request().method() === "GET") return route.continue();
    errors.push("Unexpected write to " + route.request().url());
    return route.abort();
  });
  await page.goto("http://127.0.0.1:5199/debug.html");
  const dock = page.frameLocator("iframe");
  const button = (name) => dock.getByRole("button", { name, exact: true });
  await button("Flow").click();
  await page.locator("button[data-product]").first().click();
  const quantity = page.getByLabel("Quantity");
  await quantity.fill("15");
  const stock = parseInt(
    (await page.locator(".detail small").innerText()).split("·")[1],
    10,
  );
  assert.ok(stock < 1000000);
  const amount = Math.max(16, stock + 1);
  await quantity.fill(String(amount));
  await page.getByLabel("Movement").selectOption("out");
  await page.getByLabel("Reason").fill("Stock check");
  await page.getByRole("button", { name: "Save adjustment" }).click();
  await page.getByText("Insufficient stock.").waitFor();
  await dock.locator('.entry[title="editor.save"]').click();
  await dock
    .locator("#diagram .node")
    .filter({ hasText: /^editor/i })
    .click();
  const read = dock
    .locator(".stateReads button")
    .filter({ hasText: "quantity" });
  const source = await read.locator(".writeOrigin").textContent();
  assert.match(source, /#\d+ editor.field/);
  await read.click();
  const history = dock.locator(".writeHistory");
  const current = dock.locator(".cause-node.current.on-flow");
  assert.equal(await current.getAttribute("aria-label"), "Effect store.update");
  assert.ok((await history.innerText()).includes(source.replace("← ", "")));
  const chain = await dock
    .locator(".cause-node.on-flow")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")));
  assert.ok(chain.includes("Input dom.input"));
  assert.ok(chain.includes("Message editor.field"));
  assert.ok(chain.includes("Message editor.changed.quantity"));
  assert.ok(!chain.includes("Message editor.save"));
  assert.ok((await dock.locator(".cause-node.off-flow").count()) > 0);
  await button("Previous write").click();
  assert.match(await history.innerText(), /"1" → "15"/);
  await button("Next write").click();
  assert.ok((await history.innerText()).includes('"15" → "' + amount + '"'));
  const downloadTest = async (name) => {
    await button("Generate test").click();
    assert.equal(await dock.locator("#testModule").inputValue(), "./editor.ts");
    assert.equal(await dock.getByLabel("Export name").inputValue(), "Editor");
    await dock.locator("#testModule").fill("../frontend/editor.ts");
    const download = page.waitForEvent("download");
    await button("Download test").click();
    const file = await download;
    assert.equal(
      file.suggestedFilename(),
      "pavlus-editor-" + name + ".test.ts",
    );
    const source = readFileSync(await file.path(), "utf8");
    assert.ok(
      source.includes(
        'import { Editor as subject } from "../frontend/editor.ts"',
      ),
    );
    fixtures.push([file.suggestedFilename(), source]);
  };
  await downloadTest("field");
  assert.ok(fixtures[0][1].includes("expect.any(Function)"));
  await button("Exit isolation").click();
  await dock.locator('.entry[title="editor.save"]').hover();
  await button("Isolate editor.save").click();
  await downloadTest("save");
  assert.ok(fixtures[1][1].includes('"Insufficient stock."'));
  assert.equal(await quantity.inputValue(), String(amount));
  assert.deepEqual(errors, []);
  console.log(
    "ok - Stockroom editor field history, isolated flow and read-only navigation",
  );
} finally {
  await browser.close();
}

// Run both exported fixtures in the real template-aware Stockroom project.
const cwd = resolve(import.meta.dirname, "..");
const temp = mkdtempSync(join(cwd, "generated-test-"));
try {
  const paths = fixtures.map(([name, source]) => {
    const file = join(temp, name);
    writeFileSync(file, source);
    return file;
  });
  execFileSync(
    resolve(cwd, "../../node_modules/.bin/vitest"),
    ["run", ...paths],
    { cwd, stdio: "inherit" },
  );
  execFileSync(resolve(cwd, "../../node_modules/.bin/tsc"), ["--noEmit"], {
    cwd,
    stdio: "inherit",
  });
} finally {
  rmSync(temp, { recursive: true, force: true });
}
