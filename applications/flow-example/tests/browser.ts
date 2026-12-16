// Run with the local stack up. Compare the UI and trace to a direct, read-only
// query so that edits to the database are also covered.
import assert from "node:assert/strict";
import pg from "pg";
import { chromium } from "playwright";
import type { Project } from "../frontend/Projects.ts";

const base = "http://127.0.0.1:5194";
const db = new pg.Client({
  connectionString:
    process.env.DATABASE_URL ??
    "postgres://flow:local_flow@127.0.0.1:54348/flow_example",
});
await db.connect();
const projects: Project[] = await (async () => {
  try {
    const { rows } = await db.query(
      "SELECT id, name, updated_at FROM projects ORDER BY updated_at DESC, id DESC",
    );
    return rows.map((row) => ({
      ...row,
      updated_at: row.updated_at.toISOString(),
    }));
  } finally {
    await db.end();
  }
})();
const names = projects.map((row) => row.name);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.goto(base);
  // A failed fetch should leave the component able to retry.
  await page.route(
    "**/projects",
    (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }),
    { times: 1 },
  );
  await page.click(".load-projects");
  await page.waitForSelector("[role=alert]");
  await page.click(".load-projects");
  await page.waitForSelector("output:text('200 OK')");
  assert.deepEqual(await page.locator("#app li").allTextContents(), names);
  assert.equal(await page.locator("[role=alert]").count(), 0);

  await page.click('a[href="/flow.html"]');
  await page.getByRole("slider", { name: "Animation speed" }).press("End");
  assert.equal(await page.textContent("#speedValue"), "4×");
  const timeline = page.getByRole("slider", { name: "Scenario step" });
  async function capture() {
    const response = page.waitForResponse(base + "/projects");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const res = await response;
    const rid = res.headers()["x-request-id"];
    assert.ok(rid);
    assert.deepEqual(await res.json(), { projects });
    await page.locator("#requestMode.live").filter({ hasText: rid }).waitFor();
    assert.equal(await page.textContent("#contextId"), rid);
    assert.equal(
      (await page.request.get(base + "/__trace/" + rid)).status(),
      404,
    );
    return rid;
  }
  const first = await capture();
  await page.waitForSelector("#liveResult:visible", { timeout: 20000 });
  assert.deepEqual(
    await page.locator("#liveProjects li").allTextContents(),
    names,
  );
  const data = async () =>
    (await page.locator(".jsonPanels code").allTextContents()).map((s) =>
      JSON.parse(s),
    );
  assert.equal(await page.locator("#callPanel code:visible").count(), 3);
  assert.equal(await page.locator("#inspectCall").count(), 0);
  assert.deepEqual((await data())[2].visibleProjects, names);
  await timeline.fill("14");
  assert.equal((await data())[1].rid, first);
  await page.click('#framework button[data-call="25"]');
  assert.equal(await page.textContent("#stepName"), "Read result");
  assert.equal((await data())[1].rid, first);
  assert.deepEqual((await data())[2].rows, projects);
  assert.match(await page.innerText("#openedFile"), /postgres\/mod\.ts$/);
  await page.click('#framework button[data-call="45"]');
  assert.equal(
    await page.textContent("#openedFile"),
    "compiled-templates/projects.pavlus.js",
  );
  assert.equal((await data())[2].length, projects.length);
  await timeline.fill("24");
  assert.equal(await page.inputValue("#traceCall"), "23");
  assert.deepEqual((await data())[2].rows, projects);
  assert.match(await page.innerText("#sourceCode .active"), /from projects/);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("#stepName")?.textContent === "Read result",
  );
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  assert.equal(await page.textContent("#contextId"), first);
  await timeline.press("End");
  const second = await capture();
  assert.notEqual(first, second);
  await page.selectOption("#traceCall", "22");
  assert.equal((await data())[1].rid, second);
  await page.selectOption("#traceCall", "44");
  assert.equal((await data())[2].length, projects.length);
  await page.selectOption("#traceCall", "47");
  assert.deepEqual((await data())[2], { visibleProjects: names });
  await page.click("#focusImports");
  await page.click("#apiRequest");
  assert.equal(await page.textContent("#stepName"), "Route table");
  assert.match(await page.innerText("#sourceCode .active"), /GET \/projects/);
  assert.equal((await data())[1].rid, second);
  await page.click('.fileCard[data-file$="/projects.ts"] [data-first]');
  assert.match(await page.innerText("#sourceCode .active"), /function handle/);
  assert.equal(await page.textContent("#contextId"), second);
  assert.deepEqual(errors, []);
  console.log(
    "App, retry, live PostgreSQL rows, two request IDs, patches and source selection passed.",
  );
} finally {
  await browser.close();
}
