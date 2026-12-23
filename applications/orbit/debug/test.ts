import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Page } from "playwright";
import {
  branch,
  isolate,
  flowLine,
} from "../../../framework/debug-panel/application/causality.ts";
import {
  causeIndex,
  ingest,
  messageKey,
  eventKey,
  exportTrace,
  importTrace,
  maskKeys,
} from "../../../framework/debug-panel/application/recording.ts";
import { debugOrbit } from "./start.ts";

const docker = (...args: string[]) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const password = randomBytes(16).toString("hex");
const db = docker(
  "run",
  "--rm",
  "-d",
  "--tmpfs",
  "/var/lib/postgresql/data",
  "-p",
  "127.0.0.1::5432",
  "-e",
  "POSTGRES_PASSWORD=" + password,
  "postgres:17-alpine",
);
async function workflow(url: string) {
  const app = await debugOrbit(url);
  const browser = await chromium.launch().catch(async (error) => {
    await app.close();
    throw error;
  });
  const record = () => ingest([], app.trace.hello())[0];
  const errors: string[] = [];
  async function waitFor(fn: () => boolean) {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await delay(50);
    }
    assert.fail("Trace did not arrive");
  }
  async function visit(page: Page, path: string) {
    await page.goto(app.origin + path);
    await page
      .locator('html[data-live="online"]')
      .waitFor({ state: "attached" });
  }
  try {
    const panel = await browser.newPage();
    const a = await browser.newPage();
    const b = await browser.newPage();
    for (const page of [a, b, panel]) {
      page.setDefaultTimeout(7500);
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
    }
    assert.equal((await fetch(new URL("/trace", app.panel))).status, 403);
    await panel.goto(app.panel);
    await visit(a, "/");
    await visit(b, "/demo/2");
    assert.equal(await b.locator(".account").textContent(), "Mira");
    const draft = a.getByLabel("Write a post");
    await draft.fill("Keep my draft");
    const start = record().steps.length;
    await b
      .getByRole("button", { name: "Like post", exact: true })
      .first()
      .click();
    await a
      .getByRole("button", { name: "Like post", exact: true })
      .first()
      .filter({ hasText: "8" })
      .waitFor();
    assert.equal(await draft.inputValue(), "Keep my draft");
    const updates = () =>
      record()
        .steps.slice(start)
        .filter((s) => s.message.id === "applyBlock");
    await waitFor(() => new Set(updates().map((s) => s.runtime)).size === 2);
    const trace = record();
    const graph = causeIndex(trace);
    const like = trace.steps.find((s) => s.message.id === "posts.like")!;
    const click = trace.steps
      .slice(start)
      .find((s) => s.input?.type === "click")!;
    assert.equal(click.runtime, "Tab 2 · User 2");
    for (const patch of updates()) {
      const why = branch(graph, patch.effects[0].uid, "why");
      assert(why.has(eventKey(click)));
      assert(why.has(like.effects[0].uid));
      assert([...why].some((k) => graph.nodes.get(k)?.title === "pg.query"));
      assert(
        [...why].some((k) => graph.nodes.get(k)?.step.runtime === "PostgreSQL"),
      );
      assert.equal(
        [...why].some((k) => graph.nodes.get(k)?.title === "live.refresh"),
        patch.runtime === "Tab 1 · User 1",
      );
      assert(
        flowLine(graph, isolate(graph, patch.effects[0].uid)).nodes.has(
          eventKey(click),
        ),
      );
    }
    const saveStart = trace.steps.length;
    await a
      .getByRole("button", { name: "Save post", exact: true })
      .first()
      .click();
    await a.locator("article .saved").first().waitFor();
    await waitFor(() =>
      record()
        .steps.slice(saveStart)
        .some((s) => s.message.id === "applyBlock"),
    );
    const saved = record().steps.slice(saveStart);
    assert(saved.some((s) => s.message.id === "posts.save"));
    assert(
      !saved.some(
        (s) =>
          s.runtime?.startsWith("Tab 2") || s.message.id === "live.refresh",
      ),
    );
    const wire = exportTrace(record(), maskKeys);
    assert(!/Keep my draft|orbit=|resume|<article|insert into/i.test(wire));
    assert.deepEqual(importTrace(wire).steps.length, record().steps.length);
    const graphUI = panel.frameLocator("iframe");
    for (const label of [
      "posts.like",
      "pg.query",
      "PostgreSQL",
      "Tab 2 · User 2",
      "Tab 1 · User 1",
      "dom.patch",
    ])
      await graphUI
        .locator('.cause-node[aria-label*="' + label + '"]')
        .first()
        .waitFor({ state: "attached" });
    const select = graphUI.getByLabel("Jump to action");
    await select.selectOption(messageKey(like));
    await graphUI
      .locator('.cause-node.current[aria-label*="posts.like"]')
      .waitFor();
    await graphUI.getByRole("button", { name: "Causes", exact: true }).click();
    await graphUI.locator('.cause-node[aria-label*="dom.click"]').waitFor();
    assert.equal(
      await graphUI.locator('.cause-node[aria-label*="posts.save"]').count(),
      0,
    );
    await graphUI
      .getByRole("button", { name: "What next?", exact: true })
      .click();
    await graphUI
      .locator('.cause-node[aria-label*="dom.patch"][aria-label*="User 1"]')
      .first()
      .waitFor();
    await graphUI
      .locator('.cause-node[aria-label*="dom.patch"][aria-label*="User 2"]')
      .first()
      .waitFor();
    // Send a real form value. Both users see the post, the trace only sees
    // the submit and its consequences.
    const before = record().steps.length;
    const body = "The live feed is ready. Both browsers can see this post.";
    await draft.fill(body);
    await a.getByRole("button", { name: "Post", exact: true }).first().click();
    await b.getByText(body, { exact: true }).waitFor();
    await waitFor(() =>
      record()
        .steps.slice(before)
        .some(
          (s) =>
            s.runtime === "Tab 2 · User 2" && s.message.id === "applyBlock",
        ),
    );
    const publish = record().steps.slice(before);
    const submit = publish.find((s) => s.input?.type === "submit")!;
    const inserted = publish.find((s) =>
      s.effects.some((e) => e.detail.operation === "INSERT"),
    )!;
    const other = publish.find(
      (s) => s.runtime === "Tab 2 · User 2" && s.message.id === "applyBlock",
    )!;
    const causes = branch(causeIndex(record()), other.effects[0].uid, "why");
    assert(causes.has(eventKey(submit)));
    assert(causes.has(inserted.effects[0].uid));
    assert(!JSON.stringify(app.trace.hello()).includes(body));
    // A fresh panel must replay the recording even after the action.
    await panel.reload();
    await graphUI.getByLabel("Jump to action").selectOption(messageKey(like));
    await graphUI
      .locator('.cause-node.current[aria-label*="posts.like"]')
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Orbit full-stack trace passed",
      record().steps.length,
      "steps, public Like reached both tabs, private Save stayed local",
    );
    if (process.argv.includes("--demo")) {
      console.log("Orbit", app.origin);
      console.log("Private Pavlus DevTools", app.panel);
      console.log(
        "Press Ctrl+C to close the two sessions and remove the temporary database.",
      );
      await new Promise<void>((resolve) => {
        process.once("SIGINT", () => resolve());
        process.once("SIGTERM", () => resolve());
      });
    }
  } catch (error) {
    console.error(errors.slice(-3));
    console.table(
      record()
        .steps.slice(-52)
        .map((s) => [
          s.seq,
          s.runtime,
          s.message.id,
          s.effects.map((e) => e.plugin + "." + e.type).join(","),
          s.cause,
          s.causes?.length,
        ]),
    );
    throw error;
  } finally {
    await browser.close();
    await app.close();
  }
}
try {
  const port = docker("port", db, "5432/tcp").split(":").at(-1);
  for (let i = 0; i < 60; i++) {
    try {
      docker("exec", db, "pg_isready", "-U", "postgres", "-h", "127.0.0.1");
      break;
    } catch {
      await delay(200);
    }
  }
  await workflow(
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  );
} finally {
  docker("stop", "--time", "2", db);
}
