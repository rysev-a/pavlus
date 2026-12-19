import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { LiveFrame } from "@pavlus/client/live";
import { chromium, type Page } from "playwright";
import { start } from "../server/server.ts";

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
let site: Awaited<ReturnType<typeof start>> | undefined;
const errors: string[] = [];
const frames: LiveFrame[] = [];
const loaded: string[] = [];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first();
const online = (page: Page) =>
  page.locator('html[data-live="online"]').waitFor({ state: "attached" });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true }).first().waitFor();
function observe(page: Page) {
  page.setDefaultTimeout(5500);
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
}
async function workflow(origin: string) {
  const browser = await chromium.launch();
  try {
    const nojs = await browser.newPage({ javaScriptEnabled: false });
    await nojs.goto(origin + "/post/1213");
    await nojs.getByText("That reflection!", { exact: false }).waitFor();
    await nojs.close();
    const a = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
    observe(a);
    observe(b);
    a.on("request", (r) => {
      if (r.resourceType() === "script") loaded.push(new URL(r.url()).pathname);
    });
    a.on("websocket", (socket) =>
      socket.on("framereceived", (f) =>
        frames.push(JSON.parse(String(f.payload))),
      ),
    );
    await a.goto(origin);
    await online(a);
    assert.deepEqual(frames[0]?.blocks, [], "SSR should be adopted");
    assert.deepEqual(loaded, ["/live.js"]);
    assert(!("__pv" in frames[0]), "Normal Orbit frames have no trace markers");
    const js = await (await fetch(origin + "/live.js")).text();
    assert(!js.includes("__pavlus"), "Normal builds omit the trace transport");
    const draft = a.getByLabel("Write a post");
    await draft.fill("Keep my draft");
    const node = await a.locator("article").first().elementHandle();
    await b.goto(origin + "/demo/2");
    await online(b);
    assert.equal(await b.locator(".account").textContent(), "Mira");
    assert(
      await b.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await button(b, "Like post").click();
    await button(a, "Like post").filter({ hasText: "8" }).waitFor();
    assert.equal(await draft.inputValue(), "Keep my draft");
    assert(await node!.evaluate((n) => n.isConnected));
    assert(
      frames
        .at(-1)
        ?.blocks.some(
          (block) =>
            "patches" in block && block.patches.some((p) => p.op === "text"),
        ),
    );
    console.log(
      "Reaction update",
      Buffer.byteLength(JSON.stringify(frames.at(-1))),
      "JSON bytes",
    );
    const reopened = a.waitForEvent("websocket");
    site!.reconnect();
    await reopened;
    await online(a);
    await online(b);
    assert.equal(await draft.inputValue(), "Keep my draft");
    assert(await node!.evaluate((n) => n.isConnected));
    assert.deepEqual(frames.filter((f) => f.ready).at(-1)?.blocks, []);
    console.log("Resumed on the same DOM after a socket interruption");
    console.log("Hydration, live reactions, focus and row identity passed");
    await button(a, "Comments").click();
    await a
      .getByLabel("Write a comment")
      .fill("Sent live <script>alert(1)</script>");
    await button(a, "Send comment").click();
    await a.getByText("Sent live <script>alert(1)</script>").waitFor();
    await button(b, "Comments").click();
    await b.getByText("Sent live <script>alert(1)</script>").waitFor();
    await button(a, "Attach photo").click();
    await a.getByRole("button", { name: "surf", exact: true }).click();
    await draft.fill("A new post");
    await button(a, "Post").click();
    await b.getByText("A new post", { exact: true }).waitFor();
    await a.getByText("A new post", { exact: true }).waitFor();
    assert.equal(await draft.inputValue(), "");
    await button(a, "Edit post").click();
    await a.getByLabel("Edit text").fill("Edited live");
    await button(a, "Save").click();
    await b.getByText("Edited live", { exact: true }).waitFor();
    await button(a, "Save post").click();
    await a.locator("article .saved").first().waitFor();
    await link(a, "Saved").click();
    await heading(a, "Saved");
    await a.getByText("Edited live", { exact: true }).waitFor();
    await a.goBack();
    await heading(a, "Feed");
    await button(a, "Delete post").click();
    await button(a, "Delete").click();
    await b
      .getByText("Edited live", { exact: true })
      .waitFor({ state: "detached" });
    await button(a, "Load more posts").click();
    await a.locator("article").nth(15).waitFor();
    console.log(
      "Photo post, comment, editing, saving, history, deletion and pagination passed",
    );
    await link(a, "Photos").click();
    await heading(a, "Photos");
    assert.equal(loaded.length, 2);
    assert.match(loaded[1], /upload-/);
    await a
      .locator('input[type="file"]')
      .setInputFiles("public/media/coast.jpg");
    await a.locator('.photos img[src^="/media/file-"]').waitFor();
    await button(a, "lake").click();
    await a.getByRole("dialog").waitFor();
    await a.waitForFunction(
      () => document.activeElement?.getAttribute("data-control") === "close",
    );
    await a.keyboard.press("ArrowRight");
    await a.locator("[data-gallery] img[src='/media/sound.jpg']").waitFor();
    await a.keyboard.press("Escape");
    await a.getByRole("dialog").waitFor({ state: "detached" });
    await link(a, "Messages").click();
    await heading(a, "Messages");
    await a.locator("main a[href='/messages/2']").first().click();
    await a.locator("[data-thread]").waitFor();
    await b.goto(origin + "/messages/1");
    await online(b);
    await a.getByLabel("Write a message").fill("Private hello");
    await a.getByLabel("Write a message").press("Enter");
    await b.getByText("Private hello", { exact: true }).waitFor();
    await b.getByLabel("Write a message").fill("It works!");
    await button(b, "Send message").click();
    await a.getByText("It works!", { exact: true }).waitFor();
    assert.equal(loaded.length, 4);
    await link(a, "Music").click();
    await heading(a, "Music");
    await button(a, "Play Night Lines").click();
    await a.waitForFunction(
      () => Number(document.querySelector("audio")?.currentTime) > 0,
    );
    const player = await a.locator("audio").elementHandle();
    await button(a, "Favorite Night Lines").click();
    await link(a, "Favorites").click();
    await button(a, "Play Night Lines").waitFor();
    await link(a, "Feed").click();
    await heading(a, "Feed");
    assert(await player!.evaluate((n) => n.isConnected));
    await button(a, "Next track").click();
    await a.locator("audio[src='/audio/2.wav']").waitFor();
    await button(a, "Close player").click();
    await a.locator("audio").waitFor({ state: "detached" });
    assert.equal(loaded.length, 5);
    console.log("Loaded scripts in order", loaded);
    assert.equal(
      await a.evaluate(() => performance.getEntriesByType("navigation").length),
      1,
    );
    await b.reload();
    await online(b);
    await b.getByText("Private hello", { exact: true }).waitFor();
    console.log("Private messaging, lazy keyboard plugins and reload passed");
    await a.locator(".menu a[href='/friends']").click();
    await a.getByText("Requests 1").click();
    await button(a, "Accept").click();
    await a.getByText("Nothing here yet.").waitFor();
    await link(a, "Discover").click();
    await button(a, "Add friend").click();
    await button(a, "Cancel request").waitFor();
    await a.locator(".menu a[href='/groups']").click();
    await button(a, "Create group").click();
    await a.getByLabel("Group name").fill("Testers");
    await a.getByLabel("Description").fill("Testing live applications");
    await button(a, "Create").click();
    await link(a, "Testers").click();
    await heading(a, "Testers");
    await a.locator(".menu a[href='/events']").click();
    await button(a, "RSVP").click();
    await a.locator(".event").first().getByText("Going").waitFor();
    await button(a, "Create event").click();
    await a.getByLabel("Event title").fill("Testing meetup");
    await a.getByLabel("Location").fill("Library");
    await a.getByLabel("Date and time").fill("2035-09-10T12:30");
    await button(a, "Publish").click();
    await heading(a, "Testing meetup");
    await a.getByLabel("Search Orbit").fill("lake");
    await a.getByLabel("Search Orbit").press("Enter");
    await heading(a, "Search results");
    await a.locator("article").first().waitFor();
    await link(a, "Account settings").click();
    await heading(a, "Settings");
    await a.getByLabel("Display name").fill("Alex A.");
    await button(a, "Save changes").click();
    await heading(a, "Alex A.");
    await link(a, "Notifications").click();
    await heading(a, "Notifications");
    await button(a, "Mark all as read").click();
    await a.locator(".badge").waitFor({ state: "detached" });
    console.log(
      "Friendships, groups, events, search, settings and activity passed",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(
      "Latest frames",
      JSON.stringify(frames.slice(-2)).slice(0, 480),
      errors.slice(0, 3),
    );
    throw error;
  } finally {
    await browser.close();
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
  site = await start(
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  );
  await workflow(site.origin);
} finally {
  try {
    await site?.close();
  } finally {
    docker("stop", "--time", "2", db);
  }
}
