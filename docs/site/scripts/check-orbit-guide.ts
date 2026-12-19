// Optional integration test. Run with Docker from the repository root.
// Materialize the guide's files in a scratch directory, never in the app.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Page } from "playwright";
import { orbitBook } from "./orbit-book.ts";
import { composer, feedFiles } from "./orbit-practice.ts";

const root = resolve(import.meta.dirname, "../../..");
const app = join(root, "applications/orbit");
const output = join(root, "output");
mkdirSync(output, { recursive: true });
const temp = mkdtempSync(join(output, "orbit-course-"));
const docker = (...args: string[]) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const password = randomBytes(16).toString("hex");
const run = (dir: string, ...args: string[]) =>
  execFileSync("node", args, { cwd: dir, stdio: "inherit" });
const online = (p: Page) =>
  p.locator('html[data-live="online"]').waitFor({ state: "attached" });
let db = "";
try {
  const chapters = await orbitBook();
  db = docker(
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
  const port = docker("port", db, "5432/tcp").split(":").at(-1);
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
  for (let i = 0; i < 60; i++) {
    try {
      docker("exec", db, "pg_isready", "-U", "postgres", "-h", "127.0.0.1");
      break;
    } catch {
      await delay(200);
    }
  }
  for (const name of ["feed", "notes"]) {
    const dir = join(temp, name);
    mkdirSync(dir);
    for (const entry of ["server", "public", "tsconfig.json"])
      cpSync(join(app, entry), join(dir, entry), { recursive: true });
    if (name === "feed") {
      mkdirSync(join(dir, "views"));
      for (const [file, code] of Object.entries(feedFiles))
        writeFileSync(join(dir, file), code);
      for (const slot of ["side", "rail", "player"])
        writeFileSync(join(dir, "views", slot + ".pavlus"), "div\n");
      const file = join(dir, "views/feed.pavlus");
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(
          "\nelse",
          "\n" + composer + "\nelse",
        ),
      );
    } else {
      for (const entry of ["views", "tests"])
        cpSync(join(app, entry), join(dir, entry), { recursive: true });
      const inserts = [
        "-- Fixture data",
        '      "settings",',
        '    case "settings":',
        '    ["saved",',
        '  if (area === "music")',
        "",
        '    case "profile":',
        '  it("loads each feature',
      ];
      const samples = chapters
        .filter((c) => c.id === "notes" || c.id === "save-note")
        .flatMap((c) => c.steps.map((s) => s.sample!))
        .filter((s) => !s.file.startsWith("Terminal"));
      assert.equal(samples.length, inserts.length);
      samples.forEach(({ file, code }, i) => {
        const path = join(dir, file);
        const anchor = inserts[i];
        if (!anchor) return writeFileSync(path, code);
        const text = readFileSync(path, "utf8");
        assert.ok(text.includes(anchor), anchor);
        writeFileSync(
          path,
          text.replace(anchor, () => code + "\n" + anchor),
        );
      });
      run(dir, join(root, "node_modules/vitest/vitest.mjs"), "run");
    }
    run(dir, "server/build.ts");
    execFileSync(join(root, "node_modules/.bin/tsc"), ["--noEmit"], {
      cwd: dir,
      stdio: "inherit",
    });
    const { start } = (await import(
      join(dir, "server/server.ts")
    )) as typeof import("../../../applications/orbit/server/server.ts");
    const site = await start(url);
    try {
      const browser = await chromium.launch();
      try {
        const a = await browser.newPage(),
          b = await browser.newPage();
        for (const page of [a, b]) page.setDefaultTimeout(5000);
        await a.goto(site.origin);
        await b.goto(site.origin + "/demo/2");
        await Promise.all([online(a), online(b)]);
        if (name === "feed") {
          assert.equal(await a.locator("article").count(), 8);
          assert.equal(
            (await a.request.get(site.origin + "/friends")).status(),
            404,
          );
          await b.getByLabel("New post").fill("draft");
          await a.getByLabel("New post").fill("Hello from my feed");
          await a.getByRole("button", { name: "Publish" }).click();
          await b.getByText("Hello from my feed", { exact: true }).waitFor();
          assert.equal(await b.getByLabel("New post").inputValue(), "draft");
          await a
            .locator("article")
            .filter({ hasText: "Hello from my feed" })
            .getByText("View post")
            .click();
          await a.waitForURL(/\/post\/\d+$/);
          await a.reload();
          assert.equal(await a.locator("article").count(), 1);
        } else {
          await a.getByText("Hello from my feed", { exact: true }).waitFor();
          for (const [page, text] of [
            [a, "Alex note"],
            [b, "Mira note"],
          ] as const) {
            await page.getByRole("link", { name: "My note" }).click();
            const field = page.getByLabel("Note", { exact: true });
            assert.equal(await field.inputValue(), "");
            await field.fill(text);
            await page.getByRole("button", { name: "Save note" }).click();
            await page.getByText(text, { exact: true }).waitFor();
          }
          await a.reload();
          await online(a);
          assert.equal(
            await a.getByLabel("Note", { exact: true }).inputValue(),
            "Alex note",
          );
          assert.ok(!(await a.content()).includes("Mira note"));
          for (const text of ["Updated", "   "]) {
            await a.getByLabel("Note", { exact: true }).fill(text);
            await a.getByRole("button", { name: "Save note" }).click();
            await a
              .getByText(text.trim() ? "Note saved" : /Enter between 1 and 200/)
              .waitFor();
          }
          assert.equal(
            docker(
              "exec",
              db,
              "psql",
              "-U",
              "postgres",
              "-Atc",
              "select who, body from personal_notes order by who",
            ),
            "1|Updated\n2|Mira note",
          );
        }
        console.log("Orbit guide exercise passed", name);
      } finally {
        await browser.close();
      }
    } finally {
      await site.close();
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
  if (db) docker("stop", "--time", "2", db);
}
