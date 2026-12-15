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
  await page.selectOption("#speed", "4");
  async function capture() {
    const response = page.waitForResponse(base + "/projects");
    await page.click("#run:enabled");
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
  await page.waitForSelector("#liveResult:visible");
  assert.deepEqual(
    await page.locator("#liveProjects li").allTextContents(),
    names,
  );
  await page.click("#runtimeSteps button:nth-child(3)");
  await page.click("#inspectCall");
  const data = async () =>
    (await page.locator(".jsonPanels code").allTextContents()).map((s) =>
      JSON.parse(s),
    );
  assert.equal((await data())[1].rid, first);
  await page.click("#closeDialog");
  await page.click('#framework button[data-call="25"]');
  assert.equal(await page.textContent("#stepName"), "Reply with JSON");
  assert.equal((await data())[1].rid, first);
  assert.deepEqual((await data())[2].rows, projects);
  assert.match(await page.innerText("#openedFile"), /postgres\/mod\.ts$/);
  await page.click('#framework button[data-call="45"]');
  assert.equal(
    await page.textContent("#openedFile"),
    "compiled-templates/projects.pavlus.js",
  );
  assert.equal((await data())[2].length, projects.length);
  await page.click("#runtimeSteps button:nth-child(4)");
  await page.click("#browse");
  assert.equal(await page.textContent("article.current b"), "24");
  assert.deepEqual((await data())[2].rows, projects);
  assert.match(await page.innerText("#sourceCode .active"), /from projects/);
  const second = await capture();
  assert.notEqual(first, second);
  await page.click("#callSteps button:nth-child(23)");
  assert.equal((await data())[1].rid, second);
  await page.click("#callSteps button:nth-child(45)");
  assert.equal((await data())[2].length, projects.length);
  await page.click("#callSteps button:nth-child(48)");
  assert.deepEqual((await data())[2], { visibleProjects: names });
  assert.deepEqual(errors, []);
  console.log(
    "App, retry, live PostgreSQL rows, two request IDs, patches and source selection passed.",
  );
} finally {
  await browser.close();
}
