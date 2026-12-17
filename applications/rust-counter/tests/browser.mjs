// Run against a local test instance. This resets its in-memory counter.
import assert from "node:assert/strict";
import { once } from "node:events";
import { connect } from "node:net";
import { chromium } from "playwright";

async function tcp(command) {
  const socket = connect(5203, "127.0.0.1");
  let reply = "";
  socket.setEncoding("utf8").on("data", (chunk) => { reply += chunk; });
  socket.setTimeout(3000, () => socket.destroy(Error("TCP timeout")));
  socket.end(command + "\n");
  await once(socket, "end");
  return reply.trim();
}

const base = "http://127.0.0.1:5202/";
const browser = await chromium.launch();
try {
  assert.equal(await tcp("RESET\nADD 7"), "OK 0\nOK 7");
  const nojs = await browser.newPage({ javaScriptEnabled: false });
  await nojs.goto(base);
  assert.equal(await nojs.locator("#count").textContent(), "7");
  await nojs.close();

  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(4000);
  const scripts = [], sockets = [], updates = [], errors = [];
  let sent = 0, wasmBytes = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (req.resourceType() === "script") scripts.push(new URL(req.url()).pathname);
  });
  page.on("websocket", (socket) => {
    const path = new URL(socket.url()).pathname;
    sockets.push(path);
    socket.on("framesent", () => { sent++; });
    socket.on("framereceived", ({ payload }) => {
      if (path === "/live") updates.push(JSON.parse(payload));
      else wasmBytes += payload.length;
    });
  });
  await page.goto(base);
  await page.locator("html[data-live=online]").waitFor();
  assert.deepEqual(updates[0], { ready: true, blocks: [] });
  assert.deepEqual(scripts, ["/live.js"]);
  assert.deepEqual(sockets, ["/live"]);
  const node = await page.locator("#count").elementHandle();
  const click = (name) => page.getByRole("button", { name }).click();
  const preview = (text) => page.locator("#trace").getByText(text, { exact: true }).waitFor();
  await click("Load preview");
  await preview("[StoreSet(12), Reply(12)]");
  assert.deepEqual(sockets, ["/live", "/preview"]);
  assert.ok(wasmBytes > 0);
  const before = sent;
  await page.getByRole("slider").press("ArrowLeft");
  await preview("[StoreSet(11), Reply(11)]");
  assert.equal(await tcp("GET"), "OK 7");
  assert.equal(sent, before);
  await click("Add one");
  await preview("[StoreSet(12), Reply(12)]");
  assert.equal(await tcp("GET"), "OK 8");
  assert.equal(await tcp("ADD -3"), "OK 5");
  await preview("app(Add(4), 5)");
  assert.equal(await node.textContent(), "5");
  assert.equal(updates.at(-1).blocks[0].patches[0].op, "text");
  assert.equal(await tcp("RESET\nADD 2147483647"), "OK 0\nOK 2147483647");
  await preview('[Reject("counter overflow")]');
  await click("Add one");
  await page.locator("#notice").getByText("counter overflow").waitFor();
  assert.equal(await tcp("GET"), "OK 2147483647");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click("Reset to zero");
  await preview("app(Add(4), 0)");
  assert.deepEqual(errors, []);
  console.log("Passed SSR, live text patches, TCP, local preview and overflow.", wasmBytes, "Wasm bytes");
} finally {
  await browser.close();
}
