// Recreate the extension icons and the store's small promotional tile.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const out = resolve(import.meta.dirname, "../../output/devtools");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const mark =
  '<svg viewBox="0 0 24 24" fill="#2958dd"><path d="M0 5 12 0l12 5-12 5zM0 8l12 5 12-5v4l-12 5-12-5zM0 15l12 5 12-5v4l-12 5-12-5z"/></svg>';
try {
  const page = await browser.newPage();
  for (const width of [16, 32, 48, 128]) {
    await page.setViewportSize({ width, height: width });
    await page.setContent(
      "<style>body{margin:0;height:100vh;display:grid;place-items:center}svg{width:" +
        (width === 128 ? "96px" : "96%") +
        "}</style>" +
        mark,
    );
    await page.screenshot({
      path: resolve(import.meta.dirname, "extension/icon" + width + ".png"),
      omitBackground: true,
    });
  }
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(
    `<!doctype html>
 <style>
 body{margin:0;background:radial-gradient(#c8d6f5 1px, transparent 1px) 0 0/18px 18px,#f2f6ff;font:600 16px -apple-system,sans-serif;color:#10203c;text-align:center}
 h1{font-size:30px;letter-spacing:-1px;margin:32px 0 4px;display:flex;align-items:center;justify-content:center;gap:12px}
 h1 svg{width:34px} p{margin:10px 0;color:#415b86}
 rect{stroke:#2958dd;fill:white;rx:9}text{fill:#123cae;text-anchor:middle;font:600 14px -apple-system,sans-serif}
 </style><h1>` +
      mark +
      ` Pavlus DevTools</h1><p>Trace messages and effects</p>
 <svg width="440" height="164">
 <path d="M98 105V32H342V105" stroke="#2958dd" fill="none" stroke-width="2"/>
 <rect x="163" y="12" width="114" height="40"/><text x="220" y="37">Board</text>
 <rect x="41" y="85" width="114" height="40"/><text x="98" y="110">Card 7</text>
 <rect x="285" y="85" width="114" height="40"/><text x="342" y="110">Card 8</text>
 <path d="M155 105H285" stroke="#02856d" stroke-dasharray="4 4" stroke-width="2"/><circle cx="220" cy="105" r="7" fill="#02856d"/>
 <circle cx="98" cy="62" r="7" fill="#2958dd"/></svg>`,
  );
  await page.screenshot({ path: resolve(out, "promo-440x280.png") });
} finally {
  await browser.close();
}
