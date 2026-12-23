// Run after the combined documentation build.
import assert from "node:assert/strict";

import { chromium, type Page } from "playwright";

const browser = await chromium.launch();
const errors: string[] = [];

// Keep the text, controls and start of the diagram in place while captions wrap.
async function checkCaptions(page: Page) {
  const step = page.locator("#scrub");
  const count = Number(await step.getAttribute("max"));
  const bounds = () =>
    page.evaluate(() => {
      const explain = document.querySelector<HTMLElement>("#explain")!;
      if (explain.scrollHeight > explain.clientHeight)
        throw Error("Clipped explanation");
      const diagram = document.querySelector(".lab")!.getBoundingClientRect();
      return [
        explain.getBoundingClientRect().height,
        document.querySelector(".timeline")!.getBoundingClientRect().height,
        diagram.top + window.scrollY,
        ...Array.from(document.querySelectorAll("#route .block")).flatMap(
          (node) => {
            const box = node.getBoundingClientRect();
            return [box.top + window.scrollY, box.left, box.width, box.height];
          },
        ),
      ];
    });
  for (const width of [320, 739, 1050, 1440]) {
    await page.setViewportSize({ width, height: 985 });
    const initial = await bounds();
    for (let i = 1; i <= count; i++) {
      await step.fill(String(i));
      assert.deepEqual(await bounds(), initial, `Step ${i} at ${width}px`);
    }
  }
}

async function check(
  name: string,
  path: string,
  run: (page: Page) => Promise<void>,
) {
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(5000);
  try {
    await page.context().setOffline(true);
    await page.goto(
      new URL("../" + name + "/" + path + "index.html", import.meta.url).href,
    );
    await page.locator("#count:not(:empty)").waitFor();
    const step = page.getByRole("slider", { name: "Step" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await step.press("ArrowRight");
    assert.equal(await step.inputValue(), "2");
    await step.press("Home");
    await run(page);
    await checkCaptions(page);
    for (const width of [320, 390, 820, 850, 1050, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dims = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        clipped: Array.from(
          document.querySelectorAll<HTMLElement>(
            ".block,.row,.node,.transport,.timeline,#tabs",
          ),
        )
          .filter((box) => box.scrollWidth > box.clientWidth + 1)
          .map((box) => box.className),
      }));
      assert.equal(dims.width, width);
      assert.deepEqual(dims.clipped, [], name + " at " + width);
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
try {
  await check("compiler", "keys/", async (page) => {
    const step = page.locator("#scrub");
    for (const n of [4, 1000, 10000]) {
      await page.locator("#size").selectOption(String(n));
      for (const [mode, index] of Object.entries({
        move: 1,
        other: 4,
        grow: 3,
        insert: 3,
        remove: 1,
      })) {
        await page.locator("#scenario").selectOption(mode);
        assert.equal(await page.locator("#verified").innerText(), "✓ Verified");
        const kept = n - Number(mode === "remove");
        assert.ok(
          (await page.locator("#proof").innerText()).includes(
            kept.toLocaleString("en-US") + " cards reused",
          ),
        );
        assert.deepEqual(await page.locator("#levels code").allTextContents(), [
          "[0, 0]",
          "[0, 0, 0]",
          `[0, ${index}, 0, 0]`,
        ]);
        for (let i = 1; i <= 7; i++) {
          await step.fill(String(i));
          const name =
            mode === "move"
              ? i < 7
                ? "Dani"
                : "Dana"
              : i < 7
                ? "Ben"
                : "Mira";
          assert.equal(
            await page.locator("#live").textContent(),
            `<strong>${name}</strong>`,
          );
          assert.ok(
            await page.locator("#code .focus").count(),
            `${mode} at ${i}`,
          );
        }
      }
    }
    await page.locator("#levels button").nth(1).click();
    assert.equal(await step.inputValue(), "5");
    await page.locator("#operations button").first().click();
    assert.equal(await step.inputValue(), "3");
    await page.locator("#scenario").selectOption("move");
  });
  await check("compiler", "lists/", async (page) => {
    const change = page.getByLabel("List change"),
      copy = page.getByLabel("Copy all rows");
    const metrics = () => page.locator("#metrics b").allTextContents();
    assert.deepEqual(await metrics(), ["2,000", "999", "1", "2"]);
    assert.deepEqual(await page.locator("#patches code").allTextContents(), [
      "#1000 before #1",
      '#2 → "Mira"',
    ]);
    const step = page.locator("#scrub");
    for (let i = 1; i <= 8; i++) {
      await step.fill(String(i));
      assert.ok(
        await page.locator("#code .focus").count(),
        "missing source highlight for step " + i,
      );
    }
    await copy.check();
    assert.deepEqual(await metrics(), ["2,000", "0", "1,000", "2"]);
    for (const size of ["6", "1000", "10000"]) {
      await page.getByLabel("List size").selectOption(size);
      for (const scenario of [
        "both",
        "move",
        "edit",
        "sameRow",
        "remove",
        "insert",
        "unchanged",
      ]) {
        await change.selectOption(scenario);
        for (const checked of [false, true]) {
          await copy.setChecked(checked);
          assert.equal(await page.textContent("#verified"), "✓ DOM verified");
        }
      }
    }
    await change.selectOption("both");
  });
  await check("composition", "", async (page) => {
    const step = page.locator("#scrub");
    const scenario = page.getByLabel("Scenario");
    for (const key of ["7", "8"]) {
      await page.getByLabel("Child instance").selectOption(key);
      for (const mode of ["rename", "fail", "removed", "save"]) {
        await scenario.selectOption(mode);
        await page.locator("#result").getByText("✓ Verified").waitFor();
        const len = Number(await step.getAttribute("max"));
        assert.equal(len, mode === "removed" ? 4 : mode === "rename" ? 14 : 29);
        for (let i = 1; i <= len; i++) {
          await step.fill(String(i));
          assert.equal(
            await page.locator("[aria-current=step]").getAttribute("data-step"),
            String(i - 1),
          );
          assert.ok(await page.locator("#action").textContent());
        }
        await page.locator("#passes button").first().click();
        assert.equal(await step.inputValue(), "1");
      }
    }
    await page.locator(".out").last().click();
    assert.equal(await step.inputValue(), "4");
    await page.getByRole("button", { name: "App code" }).click();
    assert.match(
      await page.locator("#code .focus").first().innerText(),
      /case "save"/,
    );
    await page.getByRole("button", { name: "Framework" }).click();
    assert.match(await page.locator("#code").innerText(), /bubbleEffect/);
  });
  console.log(
    "All walkthroughs passed in Chromium, including DOM results, source highlights, controls and responsive layouts.",
  );
} finally {
  await browser.close();
}
