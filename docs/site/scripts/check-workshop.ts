// Standalone integration test. Requires Docker and free ports 5198 and 5208.
// Each run owns a new project directory, Compose project and database volume.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium } from "playwright";
import { example, root, templates } from "./workshop-files.ts";
import { workshop } from "./workshop-server.ts";
import { workshopPage } from "./workshop.ts";

const name = "orbit-workshop-" + randomUUID();
const dir = join(root, "output", name);
const lab = workshop(name);
const html = await workshopPage();
const origin = "http://localhost:5198";
const host = createServer((req, res) => {
  if (req.url === "/__orbit") return void lab.handle(req, res);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(html);
});
await new Promise<void>((ok, fail) => {
  host.once("error", fail);
  host.listen(5198, "localhost", ok);
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (event) => {
    if (event.text().includes("pavlus/dom:")) problems.push(event.text());
  });
  const post = (body: object, from = origin) =>
    page.request.post(origin + "/__orbit", {
      headers: { origin: from },
      data: body,
    });
  assert.equal(
    (await post({ action: "open" }, "https://example.org")).status(),
    403,
  );
  assert.equal(
    (await post({ action: "save", file: "../invalid", content: "" })).status(),
    400,
  );
  assert.equal(
    (await post({ action: "command", command: "echo test" })).status(),
    400,
  );
  await page.goto(origin + "/docs/workshop.html");
  assert.equal(await page.locator(".workshop").count(), 1);
  const source = page.locator("#editor");
  assert.equal(await source.inputValue(), templates["frontend/form.pavlus"]);
  await source.focus();
  await source.press("Control+Home");
  await source.pressSequentially("abc");
  assert.ok((await source.inputValue()).includes("abc"));
  await page.locator("#reset").click();
  assert.equal(await source.inputValue(), templates["frontend/form.pavlus"]);
  await source.press("Control+s");
  await page.locator('.file.saved[data-file="frontend/form.pavlus"]').waitFor();
  await page.locator("#create").click();
  await page.locator("#start:enabled").waitFor();
  for (const [file, content] of Object.entries(templates)) {
    assert.equal(await readFile(join(dir, file), "utf8"), content);
  }
  assert.equal(
    (
      await post({
        action: "save",
        file: "backend/users.ts",
        content: "",
        previous: "stale",
      })
    ).status(),
    400,
  );
  assert.ok((await readFile(join(dir, "runtime/live.js"))).length > 0);
  assert.match(
    await readFile(join(dir, "compose.yaml"), "utf8"),
    /backend\/server.ts/,
  );
  await page.locator("#command").fill("docker compose up");
  await page.locator("#command").press("Enter");
  const frame = page.frameLocator("#preview");
  const online = () =>
    frame
      .locator("html[data-live=online]")
      .waitFor({ state: "attached", timeout: 130000 });
  await online();
  const second = await browser.newPage();
  await second.goto("http://127.0.0.1:5208/");
  await second.locator("html[data-live=online]").waitFor({ state: "attached" });
  await second.getByLabel("Name").fill("Unsent draft");
  await page.bringToFront();
  const submit = frame.getByRole("button", { name: "Create user" });
  await frame.getByLabel("Name").fill("   ");
  await frame.getByLabel("City").fill("Oslo");
  await submit.click();
  await frame.getByText(/Enter a name/).waitFor();
  const user = "O'Neil <b>One</b>";
  await frame.getByLabel("Name").fill(user);
  await submit.click();
  await frame.getByText(user).waitFor();
  await second.getByText(user).waitFor();
  assert.equal(await second.getByLabel("Name").inputValue(), "Unsent draft");
  assert.equal(await frame.getByLabel("Name").inputValue(), "");
  await page.waitForFunction(() =>
    /^rid [\w-]{12}$/.test(document.getElementById("request")!.textContent!),
  );
  const rid = (await page.locator("#request").innerText()).slice(4);
  await page.waitForFunction(
    (id) =>
      document
        .getElementById("history")!
        .textContent!.includes(id + " ws.message → pg INSERT"),
    rid,
  );
  await page.locator(".action:last-child[aria-pressed=true]").waitFor();
  assert.match(
    await page.locator("#syntax .hot").innerText(),
    /for user in users/,
  );
  await page.locator("#query").click();
  await page
    .locator("#history")
    .getByText(/\(1 row\)/)
    .waitFor();
  assert.ok((await page.locator("#history").innerText()).includes(user));
  await page.locator('.file[data-file="frontend/form.pavlus"]').click();
  const editor = page.locator("#editor");
  await editor.fill(
    (await editor.inputValue()).replace("Create user", "Add person"),
  );
  await page.locator("#save").click();
  await page.locator("#start").click();
  await frame
    .getByRole("button", { name: "Add person" })
    .waitFor({ timeout: 60000 });
  await frame.getByText(user).waitFor();
  await page.reload();
  await online();
  await frame.getByText(user).waitFor();
  await page.locator("#stop").click();
  await page.locator("#preview").waitFor({ state: "hidden" });
  assert.deepEqual(problems, []);
  console.log(
    "Workshop passed from source creation through WebSocket broadcast, SQL, restart and reload.",
  );
} finally {
  await browser.close();
  lab.detach();
  host.close();
  execFileSync(
    "docker",
    [
      "compose",
      "-p",
      "pavlus-" + name,
      "-f",
      join(example, "compose.yaml"),
      "down",
      "-t",
      "1",
      "-v",
    ],
    { stdio: "pipe" },
  );
  await rm(dir, { recursive: true, force: true });
}
