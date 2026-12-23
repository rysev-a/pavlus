// Real-browser probe: what is under the pointer on the plot, and does a
// genuine mouse drag pan the view? Run with the dev server up on 5191.
// `node probe.mjs chromium|webkit` — webkit is Safari's engine.
import { chromium, webkit } from "playwright";

const which = process.argv[2] === "webkit" ? webkit : chromium;
const browser = await which.launch({
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.log("CONSOLE ERROR:", m.text());
});

await page.goto("http://localhost:5191/");
await page.waitForTimeout(1500);

// what the pointer would actually touch at several places of the plot
const hits = await page.evaluate(() => {
  const pts = [
    [800, 450],
    [1300, 850],
    [800, 120],
    [350, 860],
    [250, 800],
  ];
  return pts.map(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return {
      at: `${x},${y}`,
      hit: el ? `${el.tagName}.${el.getAttribute("class") ?? ""}` : "none",
    };
  });
});
console.log("hit test:", JSON.stringify(hits, null, 1));

// count the real pointer events the cloth sees
await page.evaluate(() => {
  const bg = document.querySelector(".vp-bg");
  window.__events = [];
  if (!bg) return;
  for (const t of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
    bg.addEventListener(t, (e) =>
      window.__events.push(`${t}@${Math.round(e.clientX)},${Math.round(e.clientY)}`),
    );
  }
});

const vpOf = () =>
  page.evaluate(() => {
    const s = globalThis.pavlus?.store?.getState();
    return s ? { x: s.vp.x, y: s.vp.y, z: s.vp.z, drag: s.drag?.kind ?? null } : null;
  });

const before = await vpOf();
console.log("before:", JSON.stringify(before));

await page.mouse.move(800, 450);
await page.mouse.down();
await page.mouse.move(860, 490, { steps: 6 });
const mid = await vpOf();
console.log("mid-drag:", JSON.stringify(mid));
await page.mouse.up();
await page.waitForTimeout(300);

const after = await vpOf();
const events = await page.evaluate(() => window.__events);
console.log("after:", JSON.stringify(after));
console.log("cloth events:", JSON.stringify(events, null, 1));

await browser.close();
