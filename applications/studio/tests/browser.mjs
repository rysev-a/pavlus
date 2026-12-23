import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch();
const tmp = await mkdtemp(join(tmpdir(), "studio-"));
const errors = [];
const page = await browser.newPage({ viewport: { width: 1366, height: 840 } });
page.setDefaultTimeout(5000);
const btn = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const click = (name, root) => btn(name, root).click();

const screen = (name, root = page) =>
  root.getByRole("heading", { name, exact: true }).waitFor();
const pick = (label) => page.getByLabel(label, { exact: true });
const node = (id) => page.locator('[data-node="' + id + '"]');
const download = async (label, name) => {
  await click("Export");
  const ready = page.waitForEvent("download");
  await click(label);
  const target = join(tmp, name);
  await (await ready).saveAs(target);
  return target;
};
page.on("pageerror", (error) => errors.push(String(error)));
try {
  await page.goto(process.env.STUDIO_URL || "http://localhost:5200");
  assert.equal(await page.locator(".step").count(), 9);
  await node("login").waitFor({ state: "visible" });
  const start = await node("login").boundingBox();
  await page.mouse.move(start.x + 20, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(start.x + 58, start.y + 35, { steps: 5 });
  await page.mouse.up();
  assert.ok((await node("login").boundingBox()).x > start.x + 30);
  await click("Undo");
  assert.ok(Math.abs((await node("login").boundingBox()).x - start.x) < 1);

  // Select in reverse at a different zoom, then move the whole group from
  // a member other than the first one. The wires should follow during drag.
  await click("Zoom out");
  const rect = (id) => node(id).boundingBox();
  const active = () => page.locator(".step.active").count();
  const a = await rect("signup"),
    b = await rect("recovery"),
    other = await rect("login");
  await page.mouse.move(b.x + b.width + 10, b.y + b.height + 10);
  await page.mouse.down();
  await page.mouse.move(a.x - 10, a.y - 10, { steps: 5 });
  assert.equal(await active(), 2);
  await page.mouse.up();
  await page.getByText("2 steps selected").waitFor();
  const toggle = (id) => node(id).click({ modifiers: ["Shift"] });
  await toggle("login");
  assert.equal(await active(), 3);
  await toggle("login");
  assert.equal(await active(), 2);

  await page.keyboard.down("Shift");
  await page.mouse.move(other.x - 7, other.y - 7);
  await page.mouse.down();
  await page.mouse.move(other.x + other.width + 7, other.y + other.height + 7, {
    steps: 4,
  });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  assert.equal(await active(), 3);
  await toggle("login");
  assert.equal(await active(), 2);

  const paths = () =>
    page
      .locator(".line")
      .evaluateAll((els) => els.map((e) => e.getAttribute("d")));
  const before = await paths();
  await page.mouse.move(b.x + 15, b.y + 15);
  await page.mouse.down();
  await page.mouse.move(b.x + 51, b.y + 42, { steps: 5 });
  const during = await paths();
  assert.notDeepEqual(during, before);
  await page.mouse.up();
  assert.deepEqual(await paths(), during);
  assert.equal(await active(), 2);
  const movedA = await rect("signup"),
    movedB = await rect("recovery");
  assert.ok(
    Math.abs(movedA.x - a.x - 36) < 1 && Math.abs(movedA.y - a.y - 27) < 1,
  );
  assert.ok(Math.abs(movedB.x - b.x - (movedA.x - a.x)) < 0.01);
  assert.ok(Math.abs(movedB.y - b.y - (movedA.y - a.y)) < 0.01);
  assert.deepEqual(await rect("login"), other);
  await click("Undo");
  assert.deepEqual(await rect("signup"), a);
  assert.deepEqual(await rect("recovery"), b);
  await click("Redo");
  assert.deepEqual(await rect("signup"), movedA);
  await click("Undo");

  await page.mouse.move(a.x + 10, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(a.x + 55, a.y + 55);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.deepEqual(await rect("signup"), a);
  assert.equal(await active(), 2);
  await click("Pan");
  await page.mouse.move(350, 200);
  await page.mouse.down();
  await page.mouse.move(390, 240);
  await page.mouse.up();
  assert.equal(await active(), 2);
  assert.ok(Math.abs((await rect("login")).x - other.x - 40) < 1);
  await click("Select");
  await page.mouse.click(350, 200);
  assert.equal(await active(), 0);
  await page.keyboard.press("Control+a");
  assert.equal(await active(), 9);
  await page.keyboard.press("Escape");
  assert.equal(await active(), 0);
  await click("Fit diagram");
  console.log(
    "Marquee, multi-selection, group movement, cancellation and history passed.",
  );

  assert.equal(await page.getByText("Preview", { exact: true }).count(), 0);
  assert.equal(await btn("Run flow").count(), 0);
  assert.equal(await page.locator(".sidebar").count(), 0);
  assert.equal((await page.locator("#board").boundingBox()).width, 1366);
  await click("Sign in");
  await pick("Action label").fill("Log in");
  await page.keyboard.press("Enter");
  await btn("Log in").waitFor();
  await click("Undo");
  await btn("Sign in").waitFor();
  assert.equal(await page.locator("#player").count(), 0);
  await btn("Sign in").dragTo(node("signup"));
  await click("Actions");
  assert.equal(await pick("Sign in").inputValue(), "signup");
  await click("Undo");
  await click("Actions");
  await btn("Connect on canvas").first().dragTo(node("dashboard"));
  await click("Actions");
  assert.equal(await pick("Sign in").inputValue(), "dashboard");
  await click("Export");
  await click("Pavlus handler (.ts)");
  await page.getByText(/Protected page reachable/).waitFor();
  await page.keyboard.press("Escape");
  await click("Undo");
  await click("Add step");
  await click("Custom page");
  await click("Rename step");
  await pick("Step name").fill("Help");
  await pick("Step name").blur();
  await node("page1").locator("code").click();
  await pick("URL").fill("/help");
  await page.keyboard.press("Enter");
  await node("login").click();
  await click("Actions");
  await click("Add");
  await page.locator(".actionName").last().fill("Support");
  await page.locator(".actionName").last().blur();
  await btn("Connect on canvas").last().click();
  await node("page1").click();
  await page.getByText("Valid flow").waitFor();
  await page.reload();
  await click("Code");
  assert.match(await page.locator("pre").innerText(), /go\("page1"\)/);
  await click("Diagram");
  console.log("Rewiring, validation, undo and persistence passed.");

  const json = await download("Scenario (.json)", "scenario.json");
  assert.equal(JSON.parse(await readFile(json, "utf8")).nodes.length, 10);
  const html = await download("Standalone app (.html)", "app.html");
  await click("Scenario menu");
  await click("New scenario");
  assert.equal(await page.locator(".step").count(), 1);
  await click("Scenario menu");
  const open = page.waitForEvent("filechooser");
  await click("Import JSON");
  await (await open).setFiles(json);
  await node("page1").waitFor();
  assert.equal(await page.locator(".step").count(), 10);
  await click("Add step");
  await click("Custom node");
  const custom = node("custom1");
  await custom.locator("strong").click();
  await pick("Step name").fill("Review order");
  await page.keyboard.press("Enter");
  await custom.locator(".symbol").click();
  await click("Cart");
  const icon = () => custom.locator("i").getAttribute("data-icon");
  assert.equal(await icon(), "cart");
  await click("Undo");
  assert.equal(await icon(), "code");
  await click("Redo");
  assert.equal(await icon(), "cart");
  await click("Edit URL");
  await pick("URL").fill("/cancelled");
  await page.keyboard.press("Escape");
  assert.equal(await custom.locator("code").innerText(), "Add URL");
  await custom.locator("code").click();
  await pick("URL").fill("/orders/review");
  await page.keyboard.press("Enter");
  await click("Messages");
  await click("Add");
  await pick("Message ID").fill("order.approved");
  await pick("Message ID").blur();
  await pick("order.approved").selectOption("login");
  await click("Add");
  assert.equal(await pick("Message ID").count(), 2);
  await btn("Remove action").last().click();
  assert.equal(await pick("Message ID").count(), 1);
  assert.equal(await pick("order.approved").inputValue(), "login");
  await click("Close");
  await node("page1").click();
  await click("Actions");
  await click("Add");
  await pick("New action").selectOption("custom1");
  await page.getByText("Valid flow").waitFor();
  await page.reload();
  assert.equal(await icon(), "cart");
  assert.equal(await custom.locator("code").innerText(), "/orders/review");
  assert.equal(await custom.locator("strong").innerText(), "Review order");
  await custom.click();
  await click("Messages");
  assert.equal(await pick("Message ID").inputValue(), "order.approved");
  await click("Export");
  assert.equal(await btn("Standalone app (.html)").count(), 0);
  await page.keyboard.press("Escape");
  const handler = await download("Pavlus handler (.ts)", "scenario.ts");
  const code = await readFile(handler, "utf8");
  assert.match(code, /case "order.approved"/);
  assert.ok(code.includes('navigate("/orders/review")'));
  await page.setViewportSize({ width: 390, height: 770 });
  await click("Change icon");
  await click("Package");
  assert.equal(await icon(), "package");
  await click("Messages");
  const pop = await page.locator(".actions").boundingBox();
  assert.ok(
    pop.x >= 0 &&
      pop.x + pop.width <= 390 &&
      pop.y >= 56 &&
      pop.y + pop.height <= 770,
  );
  await click("Close");
  await page.setViewportSize({ width: 1366, height: 840 });
  console.log(
    "Inline icon, URL, message editing, persistence, mobile controls and TypeScript export passed.",
  );
  await page.goto(pathToFileURL(html).href);
  await screen("Login page", page);
  await page.getByLabel("Password").fill("wrong");
  await click("Sign in");
  await page.getByRole("alert").waitFor();
  await page.getByLabel("Password").fill("pavlus");
  await click("Sign in");
  await screen("Dashboard", page);
  assert.equal(new URL(page.url()).hash, "#/dashboard");
  await click("Log out");
  await screen("Login page", page);
  await click("Support");
  await screen("Help", page);
  assert.equal(new URL(page.url()).hash, "#/help");
  assert.deepEqual(errors, []);
  console.log("Standalone HTML passed.");
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-800));
  throw e;
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
