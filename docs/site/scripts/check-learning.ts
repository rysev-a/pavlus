// Run after docs:build. The bundled lessons also work from disk.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  const sizes = [320, 390, 739, 960, 1101, 1280];
  const checkWidth = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      page.url(),
    );
  };
  await page.context().setOffline(true);
  await page.goto(new URL("../intro.html", import.meta.url).href);
  const buttons = page.locator("#app .book button");
  await buttons.first().click();
  assert.equal(await buttons.first().innerText(), "Mark unread");
  for (const [i, value] of [
    "toggle",
    "onSuccess",
    "false → true",
    "Mark unread",
  ].entries()) {
    await page.locator("[data-phase]").nth(i).click();
    assert.ok((await page.locator("#result").innerText()).includes(value));
  }
  await page.locator("#restart").click();
  assert.equal(await buttons.first().innerText(), "Mark read");
  for (const width of sizes) await checkWidth(width);
  await page.locator("header.site a[href='guides.html']").click();
  const read = page.locator("#app button");
  await read.click();
  await read.click();
  assert.equal(await page.locator("#app output").innerText(), "Pages read: 2");
  for (const width of sizes) await checkWidth(width);
  await page.locator("header.site a[href='guide.html']").click();
  const files = page.locator(".editor pre");
  for (const file of await files.all()) {
    const name = await file.getAttribute("aria-label");
    if (name === "Terminal") continue;
    const source = new URL(
      `../examples/reading-list/${name === "books.json" ? "public/" : ""}${name}`,
      import.meta.url,
    );
    assert.equal(
      await file.textContent(),
      readFileSync(source, "utf8").trimEnd(),
      name!,
    );
  }
  for (const lesson of [
    "start",
    "template",
    "effects",
    "children",
    "http",
    "tests",
  ]) {
    await page.locator(`.lessons a[href="#${lesson}"]`).click();
    await page
      .locator(`[data-id="${lesson}"]:not([hidden])`)
      .waitFor({ state: "attached" });
    for (const width of sizes) await checkWidth(width);
  }
  await checkWidth(390);
  await page.locator("#chapter-select").selectOption("children");
  await page
    .locator("[data-id=children]:not([hidden])")
    .waitFor({ state: "attached" });
  await buttons.nth(1).click();
  assert.deepEqual(await buttons.allTextContents(), [
    "Mark read",
    "Mark unread",
  ]);
  assert.match(
    (await page.locator("#events").textContent()) ?? "",
    /books.time.read/,
  );
  await page.locator("#next").click();
  await page.locator("#fail").check();
  await page.locator(".more").click();
  await page.getByRole("alert").waitFor();
  await page.getByRole("button", { name: "Try again" }).click();
  await buttons.nth(2).click();
  assert.deepEqual(await buttons.allTextContents(), [
    "Mark read",
    "Mark read",
    "Mark unread",
  ]);
  assert.equal(await page.getByRole("alert").count(), 0);
  await page.locator("#restart").click();
  assert.equal(await buttons.count(), 2);
  await page.locator("#next").click();
  await page.locator("#next").click();
  await page.locator("#route .level").first().waitFor();
  await page.getByRole("link", { name: "Practice routing →" }).click();
  const suffix = page.locator("#suffix");
  const address = async (value: string) => {
    await suffix.fill(value);
    await suffix.press("Enter");
  };
  const solved = page.locator("#feedback.solved");
  await page.getByRole("button", { name: "The Time Machine" }).click();
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), "/books/time");
  await page.locator("#advance").click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), "/books/time/notes");
  assert.match(await page.locator("#fields").innerText(), /\{"id":"time"\}/);
  await page.locator("#advance").click();
  const sorted = "/books/time/notes?sort=newest";
  await address(sorted);
  await solved.waitFor();
  assert.match(await page.locator(".note").first().innerText(), /Theme/);
  await page.locator("#advance").click();
  await address(sorted + "#setting");
  await solved.waitFor();
  assert.match(await page.locator(".note.selected").innerText(), /London/);
  for (const width of sizes) await checkWidth(width);
  await page.goBack();
  assert.equal(await suffix.inputValue(), sorted);
  await page.goForward();
  await page.reload();
  assert.equal(await suffix.inputValue(), sorted + "#setting");
  await page.locator("#advance").click();
  await address("/books/time/reviews");
  await solved.waitFor();
  assert.equal(await page.locator("#outlet h3").innerText(), "Page not found");
  const current = page.url();
  for (const invalid of ["../guide.html", "//other", "/books/%ZZ"]) {
    await address(invalid);
    assert.equal(page.url(), current);
  }
  await page.locator("#reset-route").click();
  assert.equal(await suffix.inputValue(), "/books/garden");
  await page.locator("#practice").selectOption({ index: 3 });
  assert.equal(await suffix.inputValue(), sorted);
  await page.locator("#hint").click();
  await suffix.press("Enter");
  await solved.waitFor();
  assert.equal(await suffix.inputValue(), sorted + "#setting");
  await page.goto(new URL("../orbit.html", import.meta.url).href);
  const slider = page.getByRole("slider", { name: "Walkthrough step" });
  const draft = page.getByLabel("Alex’s draft");
  const count = page.locator(".reader .count");
  await draft.fill("Still writing");
  await page.getByRole("button", { name: "Like post" }).click();
  await page.locator(".player .run").click();
  assert.equal(await slider.inputValue(), "5");
  await page.getByRole("button", { name: "Data", exact: true }).click();
  assert.match(await page.locator(".listing pre").innerText(), /"key": 1213/);
  await slider.press("End");
  assert.equal(await count.innerText(), "8 likes");
  await page.locator(".save").click();
  await slider.press("End");
  assert.equal(
    await page.locator(".save").getAttribute("aria-pressed"),
    "true",
  );
  assert.match(await page.locator(".listing pre").innerText(), /"Alex": \[\]/);
  assert.equal(await count.innerText(), "8 likes");
  await page.locator('[data-node="db"]').click();
  assert.match(
    await page.locator(".listing pre").innerText(),
    /delete from reactions/,
  );
  await slider.press("End");
  await page.getByLabel("Playback speed").selectOption("4");
  await page.getByRole("button", { name: "Unlike post" }).click();
  await page.getByText("7 likes", { exact: true }).waitFor({ timeout: 7000 });
  assert.equal(await draft.inputValue(), "Still writing");
  for (const width of sizes) await checkWidth(width);
  await page.locator('.orbit a[href="workshop.html"]').click();
  assert.ok(await page.locator("#offline").isVisible());
  assert.ok(await page.locator("#start").isDisabled());
  await page.getByRole("button", { name: /Insert row/ }).click();
  assert.match(
    await page.locator("#syntax .hot").innerText(),
    /INSERT INTO users/,
  );
  for (const width of sizes) await checkWidth(width);
  await page.locator('.workshop a[href="orbit-guide.html"]').click();
  const chapters = page.locator(".chapters a");
  const book = JSON.parse((await page.locator("#orbit-book").textContent())!);
  assert.equal(await chapters.count(), book.length);
  assert.ok(book.length >= 20);
  assert.ok(book.flatMap((c: { steps: unknown[] }) => c.steps).length >= 100);
  const completed = page.locator(".verify button");
  await completed.click();
  await page.reload();
  await page.locator('.verify button[aria-pressed="true"]').waitFor();
  await completed.click();
  const filter = page.getByLabel("Search chapters");
  await filter.fill("domain.ts");
  await page.locator('[data-id="routing"]').click();
  await page.locator(".lab").waitFor();
  await page.getByRole("button", { name: "/groups", exact: true }).click();
  assert.match(
    await page.locator(".results").innerText(),
    /"feature": "social"/,
  );
  await page.getByRole("button", { name: "/groups/3", exact: true }).click();
  assert.match(
    await page.locator(".results").innerText(),
    /"feature": "posts"/,
  );
  await page.locator(".forward").click();
  await page.locator('[data-id="navigation"][aria-current="page"]').waitFor();
  await page.goBack();
  await page.locator(".lab").waitFor();
  for (const width of sizes) await checkWidth(width);
  await checkWidth(390);
  await page.locator(".contents").click();
  await page.locator('[data-id="handlers"]').click();
  await page.getByRole("button", { name: "publish", exact: true }).click();
  assert.match(await page.locator(".results").innerText(), /insert into posts/);
  assert.ok(await filter.isHidden());
  await page.reload();
  await page.getByRole("button", { name: "save", exact: true }).click();
  assert.match(await page.locator(".results").innerText(), /"privateTo"/);
  for (const chapter of book) {
    await page.evaluate((id: string) => {
      location.hash = id;
    }, chapter.id);
    await page
      .locator("#orbit-guide h1")
      .getByText(chapter.title, { exact: true })
      .waitFor();
    assert.deepEqual(
      await page.locator(".snippet pre").allTextContents(),
      chapter.steps.map((s: { sample: { code: string } }) => s.sample.code),
      "Samples in " + chapter.id,
    );
    await checkWidth(320);
    if (chapter.id === "server") {
      const files = page.locator(".snippet pre.snapshot");
      const edits = [
        "createHttpServerPlugin(",
        "verify(req)",
        "function app(",
        "createServerApp(",
      ];
      assert.equal(await files.count(), edits.length);
      let previous = "";
      for (const [i, edit] of edits.entries()) {
        const file = files.nth(i);
        const additions = await file.locator(".added").allTextContents();
        assert.ok(additions.join("").includes(edit));
        const context = await file.locator(".existing").allTextContents();
        if (i)
          assert.equal(
            context.join(""),
            previous,
            "Keep earlier lines in step " + (i + 1),
          );
        assert.equal(
          await file
            .locator(".added")
            .first()
            .evaluate((el) => getComputedStyle(el).opacity),
          "1",
        );
        assert.ok(
          await file
            .locator(".existing")
            .first()
            .evaluate((el) => Number(getComputedStyle(el).opacity) < 1),
        );
        previous = (await file.textContent())!;
      }
      assert.equal(
        previous,
        readFileSync(
          new URL(
            "../../../applications/orbit/server/server.ts",
            import.meta.url,
          ),
          "utf8",
        ).trimEnd(),
      );
      assert.equal(
        await page
          .locator(".snippet pre")
          .last()
          .locator(".existing, .added")
          .count(),
        0,
      );
      const toggle = page
        .locator(".snippet")
        .nth(1)
        .locator("button[aria-expanded]");
      await toggle.click();
      assert.equal(
        await files
          .nth(1)
          .evaluate((el) => el.clientHeight === el.scrollHeight),
        true,
      );
      await toggle.click();
      for (const width of [320, 1280, 390]) {
        await checkWidth(width);
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll("pre.snapshot")).every((pre) => {
            const top =
              pre.querySelector(".added")!.getBoundingClientRect().top -
              pre.getBoundingClientRect().top;
            return (
              top > 0 &&
              top < pre.clientHeight &&
              pre.scrollHeight > pre.clientHeight
            );
          }),
        );
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "Quick start, intro, six lessons, composition, routing, Orbit, workshop and Orbit guide passed offline, including draft preservation, private saves and public reactions.",
  );
} finally {
  await browser.close();
}
