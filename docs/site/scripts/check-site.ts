import { documentPath } from "../frontend/paths.ts";
import { quickStartCommands } from "./page.ts";
import { programs } from "../examples/development/engine-course.ts";
// Exercise the real UI kit publisher, including /<repo>/docs/ and deep links.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Locator, type Page } from "playwright";
import { bundle } from "./bundle.ts";
import { installSiteClient } from "./components.ts";
import { coreLessonsPage } from "./core-lessons.ts";
import { documentPage } from "../server/document.mjs";
import { route as siteRoute } from "../server/site.mjs";

async function checkOrder(table: Locator, column: number) {
  const values = await table.locator("tbody tr").evaluateAll((rows, index) =>
    rows.map(row => Number(row.querySelectorAll("td")[index].dataset.ms)), column);
  assert.ok(values.every(Number.isFinite));
  assert.deepEqual(values, values.toSorted((a, b) => a - b));
  assert.equal(await table.locator("th[aria-sort=ascending]").count(), 1);
  assert.equal(await table.locator("thead th").nth(column + 1).getAttribute("aria-sort"), "ascending");
}
import { build, preview } from "vite";
import { pages } from "../pages.mjs";

const site = join(import.meta.dirname, "..");
const outDir = mkdtempSync(join(tmpdir(), "pavlus-pages-"));
process.env.UI_KIT_BASE = "/";
const config = {
  root: join(site, "../../framework/ui-kit"),
  build: { outDir },
  logLevel: "error" as const,
};
const browser = await chromium.launch();
let server: Awaited<ReturnType<typeof preview>> | undefined;
try {
  await build(config);
  assert.equal(existsSync(join(outDir, "es")), false);
  assert.equal(existsSync(join(outDir, "docs/labels-es.js")), false);
  for (const lang of ["en", "ru"]) {
    const dir = lang === "en" ? "" : lang;
    const slides = readFileSync(join(outDir, dir, "docs/compiler/index.html"), "utf8");
    assert.ok(slides.includes(`url=/${dir ? dir + "/" : ""}docs#part1`));
    assert.doesNotMatch(slides, /id="decks"/);
    for (const path of [
      "index.html",
      ...pages.map((p) => documentPath(p) + "/index.html"),
      "ui-kit/button/index.html",
    ]) {
      const html = readFileSync(join(outDir, dir, path), "utf8");
      assert.ok(html.includes(`<html lang="${lang}"`), path);
      assert.match(
        html,
        /rel="canonical" href="https:\/\/pavlus\.dev\//,
      );
      assert.ok(!html.includes('hreflang="es"'), path);
      for (const code of ["en", "ru", "x-default"])
        assert.ok(html.includes(`hreflang="${code}"`), path);
      assert.match(html, /<main|<h1/);
    }
  }
  server = await preview({ ...config, preview: { port: 0 } });
  const home = server.resolvedUrls!.local[0];
  const base = new URL("docs/", home).href;
  // Only the test browser serves these lessons until the tutorial reaches Core.
  installSiteClient((await bundle("frontend/site.ts")).scripts);
  const draft = await coreLessonsPage();
  async function openCoreDraft(tab: Page, lang: "en" | "ru", hash = "") {
    const path = (lang === "ru" ? "ru/" : "") + "docs/development";
    const url = new URL(path + "-core-draft", home);
    const html = documentPage(draft, siteRoute(path), new URL(home).pathname, url.origin);
    await tab.route(
      request => request.pathname === url.pathname,
      route => route.fulfill({ contentType: "text/html", body: html }),
      { times: 1 },
    );
    await tab.goto(url.href + hash);
  }

  const crawl = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const sitemapXml = readFileSync(join(outDir, "sitemap.xml"), "utf8");
  const urls = Array.from(
    sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g),
    (m) => m[1],
  );
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.every((url) => !url.includes(".html")));
  for (const file of [
    "intro.html",
    "modules.html",
    "frontend.html",
    "server.html",
    "devtools/panel.html",
    "overview/index.html",
  ]) {
    assert.equal(existsSync(join(outDir, "docs", file)), false, file);
  }
  for (const path of [
    "docs/intro.html?source=bookmark",
    "docs/modules.html",
    "ru/docs/compiler/index.html",
    "es/",
    "es/docs/intro",
    "es/ui-kit",
    "docs/labels-es.js",
    "docs/server.html",
    "docs/frontend.html",
    "docs/devtools/panel.html",
  ]) {
    const response = await crawl.request.get(home + path, { maxRedirects: 0 });
    assert.equal(response.status(), 404, path);
  }
  for (const canonical of urls) {
    const path = new URL(canonical).pathname.slice(1);
    const response = await crawl.goto(home + path);
    assert.ok(response?.ok(), path);
    assert.equal(
      await crawl.locator('link[rel="canonical"]').getAttribute("href"),
      canonical,
    );
    assert.ok(
      await crawl.locator("meta[name=description]").getAttribute("content"),
      path,
    );
    assert.equal(
      await crawl.evaluate(() => document.documentElement.scrollWidth),
      390,
      path,
    );
    assert.ok(
      (await crawl.locator("body").innerText()).trim().length > 90,
      path,
    );
    if (path.endsWith("docs/development")) {
      assert.ok(await crawl.locator("#menu").isVisible());
      assert.ok(await crawl.locator(".outline-toggle").isHidden());
      assert.equal(await crawl.locator("h1").innerText(), path.startsWith("ru/")
        ? "Разработка приложения с нуля"
        : "Application development from scratch");
      assert.match(await crawl.locator("#product-script pre").innerText(), /button\.addEventListener\("click"/);
      assert.equal(await crawl.locator("#products #app table").count(), 0);
      assert.deepEqual(await crawl.locator(".product-flow code").allTextContents(), [
        "GET /api/products", "GET /api/products", "GET /api/shops",
      ]);
      assert.doesNotMatch(await crawl.locator(".content").innerText(), /(?:products|shops)\.json/);
      assert.equal(await crawl.locator('.core-reference, #engine-course, #menu a[href="#check-in"]').count(), 0);
      assert.equal(await crawl.locator(".content > :last-child").getAttribute("id"), "pavlus-core");
      assert.equal(await crawl.locator("#menu .item").last().getAttribute("href"), "#pavlus-core");
      assert.equal(await crawl.locator('#shop-result pre[data-source^="api/"]').count(), 14);
      assert.equal(await crawl.locator('#shop-result pre[data-source^="app/"]').count(), 9);
      assert.doesNotMatch(await crawl.locator(".content").textContent() ?? "", /server\.m?js|Node\.js|:8001/);
      assert.match(await crawl.locator("#route-test h2").innerText(), path.startsWith("ru/")
        ? /медленное соединение/
        : /Try a slow connection/);

      await openCoreDraft(crawl, path.startsWith("ru/") ? "ru" : "en");
      await crawl.locator(".core-reference > summary").click();
      assert.equal(await crawl.locator("#check-in h3").count(), 3);
      assert.deepEqual(await crawl.locator("#check-in-lab tbody td").allTextContents(), ["12", "12", "4", "12"]);
      assert.match(await crawl.locator("#why-framework pre").innerText(), /show !== state.openShow/);
      assert.equal(await crawl.locator("#engine-course option").count(), programs.length);
      assert.equal(await crawl.locator("#engine-course samp").innerText(), "5");
      assert.equal(await crawl.locator("#engine-walk .line").count(), 15);
      const queue = await crawl.locator("#queue").innerText();
      assert.match(queue, /this.queue.push/);
      assert.match(queue, /onSuccess: "paint"/);
      assert.match(await crawl.locator("#replies pre").first().innerText(), /dispatch\(\{ id: effect.onSuccess/);
      assert.equal(await crawl.locator("#live-counter output").innerText(), "4");
      assert.match(await crawl.locator("#state").innerText(), /view\.diff\(prev, next\)/);
      assert.match(await crawl.locator("#classes").innerText(), /class Counter extends ComponentWithStateAndView/);
      assert.equal(await crawl.locator("#wiring .plugin-list a").count(), 6);
      const registration = await crawl.locator("#plugins-ts").innerText();
      assert.match(registration, /audit: printer\("Audit"\)/);
      assert.match(registration, /this\.registry = Object\.assign/);
      assert.deepEqual(await crawl.locator("#startup .startup-traces li code").allTextContents(), [
        "source.init()", "log.init()", 'log.write("online")', 'log.write("ready")',
        "source.init()", "log.init()", "log.dispose()", "source.dispose()",
      ]);
      assert.match(await crawl.locator("#scope-ts pre").first().innerText(), /interface Boundary/);
      assert.deepEqual(await crawl.locator("#lifetime-lab tr.delivered code").allTextContents(), ["cards.8"]);
    }
    if (path === "docs" || path === "ru/docs") {
      assert.equal(
        await crawl.locator("#quick-start .terminal:visible pre code").textContent(),
        quickStartCommands(),
      );
    }
  }
  await crawl.close();

  const catalog = await browser.newPage({ viewport: { width: 390, height: 844 } });
  catalog.setDefaultTimeout(5000);
  const catalogRoot = home + "app/";
  const productUrl = home + "api/products";
  const shopUrl = home + "api/shops";
  for (const url of [productUrl, shopUrl, home + "api/users", home + "api/roles", home + "api/permissions"]) {
    const response = await catalog.request.get(url);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["content-type"], /^application\/json/);
    assert.ok(Array.isArray(await response.json()));
  }
  const catalogRequests: string[] = [];
  catalog.on("request", req => {
    if (req.isNavigationRequest() || req.resourceType() === "fetch")
      catalogRequests.push(req.method() + " " + req.url().slice(home.length));
  });
  const productsLink = catalog.getByRole("link", { name: "Products" });
  const shopsLink = catalog.getByRole("link", { name: "Shops" });
  const productCell = catalog.getByRole("cell", { name: "$24.50" });
  const shopCell = catalog.getByRole("cell", { name: "sales@pine.example" });
  await catalog.goto(catalogRoot + "products");
  await productCell.waitFor();
  assert.deepEqual(catalogRequests, ["GET app/products", "GET api/products"]);
  await shopsLink.click();
  await shopCell.waitFor();
  assert.equal(catalog.url(), catalogRoot + "shops");
  assert.equal(await shopsLink.getAttribute("aria-current"), "page");
  assert.equal(await catalog.locator("table").count(), 1);
  assert.deepEqual(catalogRequests, ["GET app/products", "GET api/products", "GET api/shops"]);
  await shopsLink.click();
  await shopCell.waitFor();
  await catalog.goBack();
  await productCell.waitFor();
  assert.equal(catalog.url(), catalogRoot + "products");
  await catalog.goForward();
  await shopCell.waitFor();
  await catalog.reload();
  await shopCell.waitFor();
  assert.equal(await catalog.locator("h1").innerText(), "Shops");

  // Hold a products response until the user has left the page.
  const slowUrl = productUrl;
  await catalog.route(slowUrl, () => {}, { times: 1 });
  const started = catalog.waitForRequest(slowUrl);
  const cancelled = catalog.waitForEvent("requestfailed", req => req.url() === slowUrl);
  await productsLink.click();
  await started;
  await shopsLink.click();
  await cancelled;
  await shopCell.waitFor();
  assert.equal(await productCell.count(), 0);
  await catalog.route(slowUrl, route => route.fulfill({ status: 503 }), { times: 1 });
  await productsLink.click();
  await catalog.getByText("Could not load this table. Try again.").waitFor();
  await productsLink.click();
  await productCell.waitFor();
  await catalog.goto(catalogRoot + "suppliers?city=Riga");
  await shopCell.waitFor();
  assert.equal(catalog.url(), catalogRoot + "shops?city=Riga");
  for (const [name, text] of [
    ["users", "Noah Silva"], ["roles", "Entire shop"], ["permissions", "Invite people"],
  ]) {
    await catalog.goto(catalogRoot + "admin/" + name);
    await catalog.getByRole("cell", { name: text }).waitFor();
    assert.equal(await catalog.locator(".panel.admin .record").count(), 3);
    assert.equal(await catalog.locator(".field .value").count(), 9);
    assert.equal(await catalog.locator("a[aria-current]").getAttribute("data-table"), name);
    assert.equal(await catalog.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  await productsLink.click();
  await productCell.waitFor();
  assert.equal(await catalog.locator(".panel.public .record").count(), 3);
  await catalog.goBack();
  await catalog.getByRole("cell", { name: "Invite people" }).waitFor();
  assert.equal(catalogRequests.at(-1), "GET api/permissions");
  await catalog.reload();
  await catalog.getByRole("cell", { name: "Invite people" }).waitFor();
  await catalog.goto(home + "market/users");
  await catalog.getByRole("cell", { name: "Ava Ellis" }).waitFor();
  assert.deepEqual(await catalog.locator("th").allTextContents(), ["Customer", "City", "Reviews", "Actions"]);
  await catalog.locator('a[href="admin/auth/users"]').click();
  await catalog.getByRole("cell", { name: "Noah Silva" }).waitFor();
  assert.deepEqual(await catalog.locator("th").allTextContents(), ["User", "Role", "Status", "Actions"]);
  await catalog.goBack();
  await catalog.getByRole("cell", { name: "Ava Ellis" }).waitFor();
  assert.equal(catalog.url(), home + "market/users");
  const directoryPages = await catalog.locator("a[data-table]").evaluateAll(links =>
    links.map(link => ({ path: link.getAttribute("href"), table: link.getAttribute("data-table") })));
  assert.equal(directoryPages.length, 14);
  for (const { path, table } of directoryPages) {
    const response = catalog.waitForResponse(home + "api/" + table);
    await catalog.goto(home + path);
    assert.ok((await response).ok());
    await catalog.locator("tbody tr").first().waitFor();
    assert.equal(await catalog.locator("a[aria-current]").getAttribute("href"), path);
    assert.equal(await catalog.locator(".path").innerText(), new URL(home + path).pathname);
    assert.equal(await catalog.locator("th").count(), 4);
    const rows = catalog.locator("tbody tr");
    const count = await rows.count();
    await rows.first().getByText("Edit row").click();
    assert.equal(new URL(catalog.url()).search, "?edit=1");
    const fields = catalog.locator("form input");
    const values = await fields.evaluateAll(nodes => nodes.map(n => (n as HTMLInputElement).value));
    await fields.first().fill("Updated");
    await catalog.getByText("Save", { exact: true }).click();
    await rows.first().getByText("Updated").waitFor();
    await rows.first().getByText("Delete row").click();
    assert.equal(await rows.count(), count - 1);
    await catalog.locator(".table-frame > button").click();
    assert.equal(new URL(catalog.url()).search, "?new");
    for (const [index, value] of values.entries()) await fields.nth(index).fill(value);
    await catalog.getByText("Save", { exact: true }).click();
    assert.equal(await rows.count(), count);
    if (table === "products") {
      const restock = rows.last().getByText("Restock +1");
      await restock.click();
      await restock.click();
      assert.equal(await rows.last().locator("td").nth(2).innerText(), String(Number(values[2]) + 2));
    }
    assert.ok((await catalog.locator("td").allTextContents()).every(value => value.trim()));
    assert.equal(await catalog.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  await catalog.close();

  const localized = await browser.newPage();
  const failures: string[] = [];
  localized.on("pageerror", (e) => failures.push(e.message));
  localized.on("console", (event) => {
    if (event.text().includes("server render does not match"))
      failures.push(event.text());
  });
  await localized.setViewportSize({ width: 320, height: 900 });
  await localized.goto(home + "ru/docs/compiler?source=bookmark#string-1");
  assert.equal(localized.url(), home + "ru/docs?source=bookmark#part1");
  assert.equal(
    await localized.locator("#nested-rows iframe").getAttribute("src"),
    new URL(home + "ru/docs/compiler/keys").pathname + "?embed",
  );
  await localized.getByRole("button", { name: "Содержание" }).click();
  assert.ok(await localized.locator("#menu").evaluate(el => el.scrollWidth <= el.clientWidth));
  await localized.locator('#menu a[href="#keyed-lists"]').click();
  assert.ok(await localized.locator("#menu").isHidden());
  const scrub = localized.frameLocator("#keyed-lists iframe").locator("#scrub");
  await scrub.fill("3");
  assert.ok(await scrub.evaluate((input) => input.clientWidth > 100));
  assert.equal(
    await localized.locator('#menu [aria-current="location"]').textContent(),
    "Списки с ключами",
  );
  await localized.setViewportSize({ width: 1280, height: 720 });
  await localized.goto(home + "ru/docs/compiler/lists");
  assert.equal(
    await localized.locator("h1").innerText(),
    "Обновление списков с ключами",
  );
  const switcher = localized.locator(".locale-picker");
  assert.deepEqual(await switcher.locator("a:visible").allTextContents(), ["EN", "RU"]);
  assert.equal(await switcher.locator('[aria-current="page"]').innerText(), "RU");
  await switcher.getByRole("link", { name: "English" }).click();
  await localized
    .getByRole("heading", { name: "How keyed lists update" })
    .waitFor();
  await localized.locator("#scenario").selectOption("edit");
  assert.equal(await localized.locator("#scenario").inputValue(), "edit");
  assert.deepEqual(failures, []);
  await localized.setViewportSize({ width: 390, height: 844 });
  await localized.goto(home + "docs/development?from=lesson#shop-result");
  assert.deepEqual(await switcher.locator("a:visible").allTextContents(), ["EN", "RU"]);
  assert.equal(await switcher.locator('[aria-current="page"]').innerText(), "EN");
  await switcher.getByRole("link", { name: "Русский" }).click();
  await localized.waitForURL(home + "ru/docs/development?from=lesson#shop-result");
  assert.equal(await switcher.locator('[aria-current="page"]').innerText(), "RU");
  await localized.goto(home + "ru/docs/development#products");
  const ruProducts = localized.locator("#products #app");
  await ruProducts.getByRole("button", { name: "Загрузить товары" }).click();
  await ruProducts.getByRole("cell", { name: "Клавиатура" }).waitFor();
  assert.deepEqual(await ruProducts.locator("th").allTextContents(), ["Название", "Цена", "Остаток"]);
  const ruShops = localized.locator("#shop-table");
  await ruShops.getByRole("button", { name: "Загрузить магазины" }).click();
  await ruShops.getByRole("cell", { name: "sales@pine.example" }).waitFor();
  assert.deepEqual(await ruShops.locator("th").allTextContents(), ["Магазин", "Город", "Почта"]);
  await localized.locator('#reuse-tables a[href="#routing"]').click();
  await localized.waitForURL(home + "ru/docs/development#routing");
  const previewApp = localized.frameLocator("#routing .catalog-demo");
  await previewApp.getByRole("cell", { name: "Клавиатура" }).waitFor();
  await previewApp.getByRole("link", { name: "Магазины" }).click();
  await previewApp.getByRole("cell", { name: "sales@pine.example" }).waitFor();
  assert.deepEqual(await previewApp.locator("th").allTextContents(), ["Магазин", "Город", "Почта"]);
  assert.equal(localized.url(), home + "ru/docs/development#routing");
  assert.equal(await localized.locator("#routing .catalog-links a").last().getAttribute("href"),
    new URL(home + "ru/app/shops").pathname);
  await localized.locator(".admin-demo").scrollIntoViewIfNeeded();
  const adminDemo = localized.frameLocator(".admin-demo");
  await adminDemo.getByText("Ноа Силва").waitFor();
  await adminDemo.getByRole("link", { name: "Разрешения" }).click();
  await adminDemo.getByText("Приглашать людей").waitFor();
  await localized.locator("#shop-preview").scrollIntoViewIfNeeded();
  const shop = localized.frameLocator("#shop-preview");
  await shop.getByRole("cell", { name: "Ава Эллис" }).waitFor();
  assert.equal(await localized.locator("#page-menu .catalog-links a").last().getAttribute("href"),
    new URL(home + "ru/admin/auth/roles").pathname);
  await shop.getByRole("link", { name: "Роли" }).click();
  await shop.getByText("Весь магазин").waitFor();
  await localized.getByRole("button", { name: "GET /api/roles" }).click();
  assert.match(await localized.locator("#shop-result .shop-source pre:visible").innerText(), /Entire shop/);
  assert.equal(await localized.locator("#shop-file-select").inputValue(), "api/roles");
  await localized.locator("#shop-file-select").selectOption("app/shop.css");
  assert.match(await localized.locator("#shop-result .shop-source pre:visible").innerText(), /\.admin .heading/);
  assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  await openCoreDraft(localized, "ru", "#build-" + programs.length);
  const ruDoor = localized.locator("#check-in-lab");
  await ruDoor.getByRole("button", { name: "Сначала пятница" }).click();
  await ruDoor.getByText("Ждём ответ").waitFor();
  assert.deepEqual(await ruDoor.locator("tbody th").allTextContents(), ["Пятница", "Суббота"]);
  const ruCourse = localized.locator("#engine-course");
  await ruCourse.getByRole("link", { name: "Сравнить с Pavlus →" }).waitFor();
  assert.equal(await ruCourse.locator("select").inputValue(), String(programs.length - 1));
  assert.equal(await ruCourse.locator("samp").innerText(), "screen 8\nscreen 7");
  await ruCourse.locator(".course-points button").nth(1).click();
  assert.match(await ruCourse.locator(".line.active").innerText(), /this.scopes.delete/);
  assert.match(await ruCourse.locator(".course-points [aria-pressed=true]").innerText(), /Удаляем старый контроллер/);
  assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  await ruCourse.getByRole("button", { name: "Предыдущий шаг" }).click();
  assert.equal(await ruCourse.locator("samp").innerText(), "screen 8");
  const walk = localized.locator("#engine-walk");
  assert.equal(await walk.locator(".engine-lab").count(), 1);
  await walk.getByRole("button", { name: "Следующий шаг" }).click();
  assert.match(await walk.locator(".engine-note").innerText(), /хранилище пока остаётся 4/);
  const ruCounter = localized.locator(".counter-demo");
  await ruCounter.getByRole("button", { name: "+1" }).click();
  assert.equal(await ruCounter.locator("output").innerText(), "5");
  await ruCounter.getByRole("button", { name: "Вывести в консоль" }).click();
  assert.match(await ruCounter.innerText(), /report\.write/);
  assert.match(await ruCounter.innerText(), /Эффекты приложения/);
  const ruLab = localized.locator("#lifetime-lab");
  const ruLabHeight = await ruLab.evaluate(node => node.clientHeight);
  await ruLab.getByRole("button", { name: "Заново открыть карточку 7" }).click();
  assert.equal(await ruLab.evaluate(node => node.clientHeight), ruLabHeight);
  assert.deepEqual(await ruLab.locator("tbody strong").allTextContents(), ["Пропущен", "Доставлен", "Доставлен"]);
  assert.match(await ruLab.locator('[aria-hidden="false"]').innerText(), /разные сигналы/);
  assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(failures, []);
  await localized.setViewportSize({ width: 1280, height: 720 });
  await localized.goto(home + "ru/docs/modules");
  await localized.locator("#fileTree summary").first().waitFor();
  const paths = await localized.locator("#fileTree button").evaluateAll((files) =>
    files.map((file) => {
      const parts = [];
      let folder = file.closest("details");
      while (folder) {
        parts.unshift(folder.querySelector("summary")!.textContent);
        folder = folder.parentElement?.closest("details") ?? null;
      }
      const path = file.getAttribute("title")!;
      return [parts.join("/"), path.slice(0, path.lastIndexOf("/"))];
    }),
  );
  assert.ok(paths.length > 0);
  for (const [actual, expected] of paths) assert.equal(actual, expected);
  const headers = await localized.locator(".folderPane h2").allTextContents();
  for (const name of ["frontend", "backend"])
    assert.ok(headers.some((text) => text.includes("applications/flow-example/" + name)));
  await localized.goto(home + "ru/docs/performance");
  assert.equal(await localized.locator("table.matrix").count(), 1);
  assert.match(await localized.locator(".machine").innerText(), /Chromium/);
  await localized.getByRole("button", { name: "Новые массивы · мс" }).click();
  assert.equal(await localized.locator(".matrix tbody tr").count(), 7);
  await localized.getByRole("button", { name: "Ускорение" }).click();
  assert.equal(await localized.locator(".matrix tbody tr").count(), 6);
  await localized.setViewportSize({ width: 390, height: 900 });
  await localized.goto(home + "ru/docs#quick-start");
  await localized.getByRole("heading", { name: "Быстрый старт" }).waitFor();
  await localized.getByRole("button", { name: "Прочитать страницу" }).click();
  assert.equal(await localized.locator("#app output").innerText(), "Прочитано страниц: 1");
  assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const [label, flag] of [["Сервер", "backend"], ["Фулстек", "fullstack"]]) {
    await localized.getByRole("radio", { name: label }).check();
    const commands = await localized.locator("#quick-start .terminal:visible").innerText();
    assert.ok(commands.includes("npx pavlus new my-app --" + flag));
    assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  await localized.goto(home + "ru/docs/performance#dashboard");
  await localized.getByRole("heading", { name: "Трафик API" }).waitFor();
  assert.equal(await localized.locator(".metrics b").nth(2).innerText(), "42 мс");
  await localized.getByRole("button", { name: "Оповещение" }).click();
  assert.equal(await localized.locator(".traffic aside").innerText(), "Слишком много ошибок");
  assert.equal(await localized.locator(".matrix tbody tr").count(), 6);
  assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(failures, []);
  await localized.close();
  // Use a clean context with the real HTTP cache enabled, before installing routes.
  const guide = await browser.newPage({
    viewport: { width: 390, height: 800 },
  });
  guide.setDefaultTimeout(5000);
  const sockets: string[] = [];
  guide.on("websocket", (ws) => sockets.push(ws.url()));
  const guideErrors: string[] = [];
  guide.on("pageerror", (e) => guideErrors.push(e.message));
  const measurements = () =>
    guide.evaluate(() =>
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((r) => r.name.includes("/pavlus-assets/"))
        .map((r) => ({
          file: r.name.split("/").pop()!.slice(65),
          size: r.encodedBodySize,
          transfer: r.transferSize,
        }))
        .sort((a, b) => a.file.localeCompare(b.file)),
    );
  for (const warm of [false, true]) {
    if (warm) await guide.getByRole("button", { name: "Reload page" }).click();
    else await guide.goto(base + "rust#cache-demo");
    await guide.waitForSelector("html[data-status=live]");
    const panel = guide.locator("#cache-demo");
    const initial = await measurements();
    assert.deepEqual(
      initial.map((r) => r.file),
      [
        "boot.js",
        "cache.wasm",
        "core.js",
        "dom.js",
        "events.js",
        "guide.js",
        "modules.js",
        "session.js",
        "store.js",
        "timings.js",
      ],
    );
    await panel.getByRole("button", { name: "Show files" }).click();
    await panel.locator(".cache-row").first().waitFor();
    const rows = await measurements();
    assert.equal(rows.length, initial.length + 1);
    assert.ok(rows.some((r) => r.file === "files.js"));
    assert.equal(await panel.locator(".cache-row").count(), rows.length);
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    for (const suffix of [".js", ".wasm"]) {
      const files = rows.filter((r) => r.file.endsWith(suffix));
      console.log(
        "Static docs",
        warm ? "reload" : "cold",
        suffix,
        "body",
        files.reduce((a, r) => a + r.size, 0),
        "transfer",
        files.reduce((a, r) => a + r.transfer, 0),
      );
      for (const row of files) {
        assert.ok(
          row.size > 0 && (warm ? row.transfer === 0 : row.transfer > 0),
          JSON.stringify(row),
        );
      }
    }
    assert.equal(
      await panel.locator(".cache-summary strong").last().innerText(),
      warm ? "11 / 11" : "0 / 11",
    );
    await panel.getByRole("button", { name: "Hide files" }).click();
    await panel.locator(".cache-row").first().waitFor({ state: "detached" });
  }
  // Exercise actual Rust Wasm in four independent views. Speed is machine
  // dependent, so check the output and transport instead of timing thresholds.
  const bench = guide.locator("#snapshot-bench");
  const snapshotTables=guide.locator("#frameworks details");
  assert.equal(await snapshotTables.count(),5);
  assert.equal(await snapshotTables.first().locator("tbody tr").count(),9);
  for (const table of await snapshotTables.all()) {
    assert.ok(await table.locator("td.fastest").count() >= 3);
    assert.equal(await table.locator("td").count(), 27);
    await checkOrder(table, 2);
  }
  const firstTable = snapshotTables.first();
  for (const column of [0,1,2]) {
    await firstTable.locator("thead button").nth(column).click();
    await checkOrder(firstTable,column);
  }
  const workers: string[] = [];
  guide.on("worker", (worker) => workers.push(worker.url()));
  const runBench = async () => {
    await bench.getByRole("button", { name: "Run benchmark" }).click();
    await bench.getByText(/Patches match/).waitFor({ timeout: 60000 });
  };
  await runBench();
  assert.equal(workers.filter(url => url.endsWith("-snapshot.js")).length, 6);
  const samples = bench.locator("button.snapshot-line");
  assert.equal(await samples.count(), 3);
  for (const [index, size] of [1000, 10000, 100000].entries()) {
    await samples.nth(index).click();
    assert.deepEqual(JSON.parse(await bench.locator("pre code").innerText()), [
      ["list", [0], [], [[size - 1, 0]]],
      ["text", [0, 2], "Edited"],
    ]);
    const metrics = await bench.locator(".snapshot-row b").allTextContents();
    assert.equal(metrics.length, 12);
    assert.ok(metrics.every(time => /^<?[0-9]+[.][0-9]+ ms$/.test(time)));
  }
  await bench.getByLabel("Snapshot size").selectOption("1000");
  await bench.getByLabel("Snapshot change").selectOption("edit");
  await runBench();
  assert.deepEqual(JSON.parse(await bench.locator("pre code").innerText()), [
    ["text", [0, 1], "Edited"],
  ]);
  await bench.getByLabel("Snapshot change").selectOption("same");
  await runBench();
  assert.equal(await bench.locator("pre code").innerText(), "[]");
  assert.equal(await samples.count(), 0);
  assert.ok(await bench.evaluate(el => el.scrollWidth <= el.clientWidth));
  await guide.locator("#cache-demo").getByRole("button", { name: "Show files" }).click();
  await guide.locator("#cache-demo .cache-row").first().waitFor();
  assert.equal(await guide.locator("#cache-demo .cache-row").count(), 11);
  assert.deepEqual(sockets, []);
  assert.deepEqual(guideErrors, []);
  await guide.close();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message + " " + page.url()));
  await page.goto(home);
  assert.equal(page.url(), home);
  await page.locator(".hero h1").waitFor();
  const header = page.locator("header.site");
  const headerLinks = () =>
    header.locator(".site-row > a, #site-links a").evaluateAll((links) =>
      links.map((a) => ({
        label: a.textContent?.trim(),
        url: (a as HTMLAnchorElement).href,
        font: getComputedStyle(a).font,
        padding: getComputedStyle(a).padding,
      })),
    );
  const landingLinks = await headerLinks();
  const map = page.locator(".site-map");
  assert.deepEqual(await map.locator("h3").allTextContents(), [
    "Guides",
    "Docs",
    "UI kit",
    "DevTools",
  ]);
  for (const url of await map
    .locator("a")
    .evaluateAll((items) =>
      items.map((item) => (item as HTMLAnchorElement).href),
    )) {
    assert.ok(
      url === home + "docs" ||
        url === home + "docs#part1" ||
        url.startsWith(base) ||
        url.startsWith(home + "ui-kit"),
      url,
    );
  }
  assert.equal(
    await map
      .getByRole("link", { name: "Project dashboard" })
      .getAttribute("href"),
    new URL(home + "ui-kit/templates/dashboard").pathname,
  );
  assert.deepEqual(await header.locator(".site-row nav a").allTextContents(), [
    "Guides",
    "Docs",
    "UI kit",
    "DevTools",
    "GitHub ↗",
  ]);
  const guides = header.getByRole("link", { name: "Guides", exact: true });
  const lessons = page.getByRole("navigation", { name: "Guide sections" });
  const docs = header.getByRole("link", { name: "Docs", exact: true });
  const overview = header.getByRole("link", { name: "Overview" });
  const topics = page.getByRole("navigation", {
    name: "Documentation sections",
  });
  await page.locator('.hero a[href="#flow-demo"]').click();
  assert.equal(page.url(), home + "#flow-demo");
  await header.getByRole("link", { name: "UI kit" }).click();
  assert.equal(page.url(), home + "ui-kit");
  await page.getByRole("heading", { name: "UI kit", exact: true }).waitFor();
  assert.deepEqual(await headerLinks(), landingLinks);
  assert.equal(await header.locator("a.on").innerText(), "UI kit");
  const search = page.getByRole("searchbox", { name: "Search elements" });
  const cards = page.locator(".specimen");
  assert.equal(await cards.count(), 12);
  await search.fill("button");
  assert.equal(await cards.count(), 1);
  await search.fill("no-such-control");
  await page.getByText("No matching elements").waitFor();
  await page.getByRole("button", { name: "Clear search" }).click();
  assert.equal(await search.inputValue(), "");
  const sections = page.getByRole("navigation", { name: "UI kit sections" });
  await sections.getByRole("link", { name: /Blocks/ }).click();
  assert.equal(page.url(), home + "ui-kit/blocks");
  assert.equal(await cards.count(), 5);
  await page.locator(".task input").last().click();
  assert.equal(
    await page.locator(".pv-tasks p").innerText(),
    "3 of 3 tasks complete",
  );
  await sections.getByRole("link", { name: /Templates/ }).click();
  assert.equal(await cards.count(), 2);
  assert.equal(
    await page.locator(".pv-tasks p").innerText(),
    "2 of 3 tasks complete",
  );
  const role = page.locator(".pv-team select").first();
  await role.selectOption({ label: "Owner" });
  const panels = page.locator(".pv-settings nav button");
  await panels.nth(1).click();
  await page.getByText("Play sounds").click();
  await page.getByText("Notification sounds are muted.").waitFor();
  await panels.first().click();
  assert.equal(await role.locator("option:checked").innerText(), "Owner");
  const languagePicker = header.locator(".locale-picker");
  const russian = languagePicker.getByRole("button", { name: "Русский" });
  const english = languagePicker.getByRole("button", { name: "English" });
  await russian.click();
  assert.equal(await russian.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("html").getAttribute("lang"), "ru");
  assert.equal(await role.locator("option:checked").innerText(), "Владелец");
  await panels.nth(1).click();
  await page.getByText("Звук уведомлений отключён.").waitFor();
  await panels.nth(2).click();
  const comment = page.locator(".pv-feedback textarea");
  await comment.fill("Спасибо, thanks!");
  await page.setViewportSize({ width: 390, height: 800 });
  assert.deepEqual(await languagePicker.locator("button:visible").allTextContents(), ["EN", "RU"]);
  await english.click();
  assert.equal(await comment.inputValue(), "Спасибо, thanks!");
  await page.getByText("Submit feedback").click();
  await page.getByText("Thanks for your feedback").waitFor();
  assert.equal(page.url(), home + "ui-kit/templates");
  await page.reload();
  await page.getByRole("heading", { name: "UI kit", exact: true }).waitFor();
  assert.equal(await english.getAttribute("aria-pressed"), "true");
  await page.getByRole("link", { name: /Elements/ }).click();
  const searchElements = page.getByRole("searchbox", {
    name: "Search elements",
  });
  await searchElements.fill("button");
  assert.equal(await cards.count(), 1);
  await searchElements.fill("");
  await sections.getByRole("link", { name: /Elements/ }).click();
  await page.locator('[data-example="button"] .card-info').click();
  assert.equal(page.url(), home + "ui-kit/button");
  const buttonTitle = page.getByRole("heading", {
    name: "Button",
    exact: true,
  });
  await buttonTitle.waitFor();
  await page.reload();
  await buttonTitle.waitFor();
  const follow = page.locator(".pv-follow");
  await follow.click();
  assert.equal(await follow.getAttribute("aria-pressed"), "true");
  const files = page.locator(".file-tabs select");
  await files.selectOption({ label: "labels.ts" });
  await russian.click();
  assert.equal(await follow.innerText(), "Вы подписаны");
  assert.match(
    await page.locator(".source-window pre").innerText(),
    /Подписаться/,
  );
  assert.equal(await page.locator(".file-bar span").innerText(), "labels.ts");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await english.click();
  await page.locator(".reset").click();
  assert.equal(await follow.getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "button.ts", exact: true }).click();
  await page.locator(".source-window pre .tk-kw").first().waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(home).origin,
  });
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    await page.locator(".source-window pre").textContent(),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(await headerLinks(), landingLinks);
  await docs.click();
  assert.equal(page.url(), home + "docs");
  assert.deepEqual(await topics.locator("a").allTextContents(), [
    "Overview",
    "Intro",
    "Development",
    "Data flow",
    "Compiler",
    "Performance",
    "Rust + Wasm",
  ]);
  assert.doesNotMatch(await topics.innerText(), /Under the hood/i);
  const firstSection = page.locator("#menu a").first();
  assert.equal(await firstSection.innerText(), "Quick start");
  await firstSection.click();
  assert.equal(page.url(), home + "docs#quick-start");
  const starter = page.locator("#quick-start");
  await starter.getByRole("button", { name: "Copy" }).click();
  await starter.getByRole("button", { name: "Copied" }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    quickStartCommands(),
  );
  await starter.getByRole("button", { name: "Read a page" }).click();
  assert.equal(await starter.locator("output").innerText(), "Pages read: 1");
  assert.equal(await starter.locator("a").evaluate((a) => (a as HTMLAnchorElement).href), home + "docs/guides");
  for (const type of ["backend", "fullstack"] as const) {
    await starter.locator(`input[value="${type}"]`).check();
    await starter.getByRole("button", { name: "Copy", exact: true }).click();
    await starter.getByRole("button", { name: "Copied" }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), quickStartCommands(type));
    assert.match(await starter.innerText(), /Hello from Pavlus!/);
  }
  await starter.getByRole("radio", { name: "Frontend" }).check();
  assert.equal(await starter.locator("output").innerText(), "Pages read: 1");
  await page.locator('#menu a[href="#server"]').click();
  assert.match(await page.locator("#server").innerText(), /pg.query/);
  await topics.getByRole("link", { name: "Performance" }).click();
  const matrix = page.locator(".matrix");
  await matrix.waitFor();
  assert.equal(await page.locator("main table").count(), 1);
  const modes = page.locator(".measure button");
  const rowCount = page.locator(".row-filter select");
  assert.equal(await page.locator('.measure [aria-pressed="true"]').textContent(), "Snapshot · ms");
  assert.doesNotMatch(await page.locator("main.performance").textContent() ?? "", /Wasm|rustup/i);
  for (const [mode, count, cols] of [
    ["Snapshot · ms", 6, 12],
    ["Targeted · ms", 6, 12],
    ["Fresh arrays · ms", 7, 15],
    ["Speedup", 6, 12],
  ] as const) {
    await modes.filter({ hasText: mode }).click();
    assert.equal(await page.locator('.measure [aria-pressed="true"]').textContent(), mode);
    assert.equal(await matrix.locator("tbody tr").count(), count);
    assert.equal(await matrix.locator("td").count(), count * cols);
    assert.equal(await matrix.locator('th[scope="row"]', {hasText:"Worker"}).count(), count - 6);
    assert.equal(await matrix.locator("tr", { hasText: /Wasm/i }).count(), 0);
    for (const col of [0, cols - 1]) {
      await matrix.locator("thead button").nth(col).click();
      const values = await matrix.locator("tbody tr").evaluateAll((rows, index) =>
        rows.map(row => Number(row.querySelectorAll("td")[index].dataset.value)), col);
      assert.ok(values.every(Number.isFinite));
      assert.deepEqual(values, values.toSorted((a, b) => mode === "Speedup" ? b - a : a - b));
    }
    for (const size of ["1000", "10000", "100000"]) {
      await rowCount.selectOption(size);
      assert.equal(await matrix.locator("td").count(), count * cols / 3);
      assert.equal(await matrix.locator("th[aria-sort]").count(), 1);
    }
    await rowCount.selectOption("0");
  }
  await modes.first().click();
  assert.equal(await matrix.locator("td").count(), 72);
  const method = page.locator(".bench-notes").nth(1);
  await method.locator("summary").click();
  assert.equal(await method.locator("ul").last().locator("li").count(), 3);
  await method.locator("summary").click();
  await page.locator("#rankings > summary").click();
  const ranks = page.locator(".rankings");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const size of ["1,000", "10,000", "100,000"]) {
      await ranks.locator(`input[value="${size}"]`).check();
      for (const mode of ["snapshot", "targeted"]) {
        await ranks.locator(`input[value="${mode}"]`).check();
        const grid = ranks.locator(".rank-grid:visible");
        assert.equal(await grid.getAttribute("data-mode"), mode);
        assert.equal(await grid.locator(".rank-chart").count(), 4);
        for (const chart of await grid.locator(".rank-chart").all()) {
          const values = (await chart.locator(".rank-row > span:last-child").allTextContents()).map(Number);
          assert.equal(values.length, 6);
          assert.deepEqual(values, values.toSorted((a, b) => a - b));
          assert.deepEqual(await chart.locator(".highlight b").allTextContents(), ["Pavlus"]);
          assert.ok(await chart.evaluate((el) => el.scrollWidth <= el.clientWidth));
        }
      }
    }
  }
  await page.locator("#list-updates > summary").click();
  const access = page.locator(".handler-paths > div");
  assert.equal(await access.count(), 5);
  assert.equal(await access.filter({ has: page.locator("dt", { hasText: "edit" }) }).locator("dd code").last().textContent(), "rows.0.name");
  const demo = page.locator(".list-demo");
  const names = demo.locator("li");
  for (const [label, expected] of [
    ["Last to first", "Cleo Ada Ben"],
    ["Edit first", "Cleo! Ada Ben"],
    ["Remove first", "Ada Ben"],
    ["Add", "Ada Ben User 3"],
    ["Reset", "Ada Ben Cleo"],
  ]) {
    await demo.getByRole("button", { name: label, exact: true }).click();
    assert.equal((await names.allTextContents()).join(" "), expected);
  }
  await modes.filter({ hasText: "Fresh arrays" }).click();
  await rowCount.selectOption("10000");
  await page.locator('.workloads a[href="#dashboard"]').click();
  const traffic = page.locator(".dashboard-demo");
  await traffic.waitFor();
  assert.equal(page.url(), base + "performance#dashboard");
  assert.equal(await demo.isVisible(), false);
  assert.equal(await rowCount.inputValue(), "0");
  assert.deepEqual(await matrix.locator('[scope="colgroup"]').allTextContents(),
    ["One metric", "Live tick", "Alert", "Full refresh"]);
  assert.deepEqual(await modes.allTextContents(), ["Snapshot · ms", "Targeted · ms", "Speedup"]);
  assert.equal(await ranks.locator(".rank-chart:visible").count(), 4);
  assert.equal(await matrix.locator("td").count(), 72);
  for (const size of ["96", "1440", "24"]) {
    await rowCount.selectOption(size);
    assert.equal(await traffic.locator(".bars i").count(), Number(size));
    assert.equal(await matrix.locator("td").count(), 24);
  }
  const metricValues = traffic.locator(".metrics b");
  const lastBar = traffic.locator(".bars i").last();
  const height = await lastBar.getAttribute("style");
  await traffic.getByRole("button", { name: "One metric" }).click();
  assert.deepEqual(await metricValues.allTextContents(), ["24560", "313", "42 ms", "0"]);
  await traffic.getByRole("button", { name: "Live tick" }).click();
  assert.notEqual(await lastBar.getAttribute("style"), height);
  assert.equal(await metricValues.first().textContent(), "24573");
  await traffic.getByRole("button", { name: "Alert" }).click();
  assert.equal(await traffic.locator("aside").innerText(), "High error rate");
  await traffic.getByRole("button", { name: "Full refresh" }).click();
  assert.equal(await traffic.locator("aside").count(), 0);
  assert.deepEqual(await metricValues.allTextContents(), ["24612", "316", "70 ms", "4"]);
  for (const mode of ["Targeted", "Speedup"]) {
    await modes.filter({ hasText: mode }).click();
    const first = await matrix.locator("td").first().innerText();
    assert.equal(first.endsWith("×"), mode === "Speedup");
    const column = mode === "Speedup" ? 3 : 0;
    for (const reverse of [false, true]) {
      await matrix.locator("thead button").nth(column).click();
      const values = await matrix.locator(`td:nth-child(${column + 2})`).evaluateAll(cells =>
        cells.map(cell => Number(cell.getAttribute("data-value"))));
      const descending = (mode === "Speedup") !== reverse;
      assert.equal(values.length, 6);
      assert.deepEqual(values, values.toSorted((a, b) => descending ? b - a : a - b));
    }
  }
  await page.goBack();
  await traffic.waitFor({ state: "hidden" });
  assert.equal(await matrix.locator("td").count(), 72);
  assert.equal(await demo.isVisible(), true);
  await page.goForward();
  await traffic.waitFor();
  await page.reload();
  await traffic.waitFor();
  assert.equal(await page.locator("main table").count(), 1);
  await topics.getByRole("link", { name: "Rust" }).click();
  assert.equal(page.url(), base + "rust");
  const trace = page.locator("#delivery");
  const selectStep = (name: string) =>
    trace.getByRole("button", { name }).click();
  const listing = trace.locator("pre");
  await selectStep("thread.wasm + JS");
  assert.match(await listing.innerText(), /composer\.js/);
  assert.match(await listing.innerText(), /store\.js/);
  assert.match(await listing.innerText(), /modules\.js/);
  assert.match(
    await page.locator("#lazy-children pre").innerText(),
    /plugin: "panel"/,
  );
  assert.match(
    await page.locator("#handshake pre").innerText(),
    /store\.updated/,
  );
  await selectStep("Source");
  assert.match(await listing.innerText(), /Frame::Binary/);
  await selectStep("Next step");
  assert.match(await listing.innerText(), /WebAssembly\.compile/);
  await selectStep("Example");
  await selectStep("diff() → DOM");
  assert.match(await listing.innerText(), /Helpful · 3/);
  await selectStep("TypeScript · Plugin");
  await selectStep("04 plugins");
  assert.match(await listing.innerText(), /"plugins": \["gallery"\]/);
  await selectStep("JavaScript");
  assert.match(await listing.innerText(), /app.use/);
  await selectStep("Play");
  await trace
    .getByRole("button", { name: "Replay" })
    .waitFor({ timeout: 7000 });
  assert.match(await listing.innerText(), /"paint"/);
  await overview.click();
  await topics.getByRole("link", { name: "Intro" }).click();
  assert.equal(page.url(), base + "intro");
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url() === productUrl) requests.push(request.method());
  });
  await topics.getByRole("link", { name: "Development" }).click();
  assert.equal(page.url(), base + "development");
  const products = page.locator("#products #app");
  const loadProducts = products.getByRole("button", { name: "Load products" });
  await loadProducts.waitFor();
  assert.deepEqual(requests, []);
  assert.equal(await products.locator("table").count(), 0);
  await loadProducts.click();
  await products.getByRole("cell", { name: "USB hub" }).waitFor();
  assert.deepEqual(requests, ["GET"]);
  assert.deepEqual(await products.locator("td").allTextContents(), [
    "Keyboard", "$49.00", "12", "Mouse", "$24.50", "8", "USB hub", "$19.00", "0",
  ]);
  await page.route(productUrl, (route) => route.fulfill({
    json: [{ name: "<b>New product</b>", price: 2, stock: 5 }],
  }), { times: 1 });
  await loadProducts.click();
  await products.getByText("<b>New product</b>").waitFor();
  assert.equal(await products.locator("table").count(), 1);
  assert.equal(await products.locator("tbody tr").count(), 1);
  await page.route(productUrl, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await loadProducts.click();
  await products.getByText("Could not load products. Try again.").waitFor();
  await loadProducts.click();
  await products.getByRole("cell", { name: "USB hub" }).waitFor();
  assert.deepEqual(requests, ["GET", "GET", "GET", "GET"]);
  await page.locator('#run-products a[href="#tables"]').click();
  await page.waitForURL(base + "development#tables");
  const secondProducts = page.locator("#product-table");
  const shops = page.locator("#shop-table");
  const loadShops = shops.getByRole("button", { name: "Load shops" });
  assert.equal(await page.locator("#tables table").count(), 0);
  await loadShops.click();
  await shops.getByRole("cell", { name: "sales@pine.example" }).waitFor();
  assert.deepEqual(await shops.locator("th").allTextContents(), ["Shop", "City", "Email"]);
  assert.equal(await secondProducts.locator("table").count(), 0);

  // Keep the shop request in flight while the product table loads.
  let releaseShop!: () => void;
  const pendingShop = new Promise<void>(resolve => { releaseShop = resolve; });
  await page.route(shopUrl, async route => {
    await pendingShop;
    await route.fulfill({ status: 503 });
  }, { times: 1 });
  await loadShops.click();
  try {
    assert.ok(await loadShops.isDisabled());
    await secondProducts.getByRole("button", { name: "Load products" }).click();
    await secondProducts.getByRole("cell", { name: "$24.50" }).waitFor();
    assert.ok(await loadShops.isDisabled());
  } finally {
    releaseShop();
  }
  await shops.getByText("Could not load this table. Try again.").waitFor();
  assert.equal(await secondProducts.locator("tbody tr").count(), 3);
  await loadShops.click();
  await shops.getByRole("cell", { name: "team@orbit.example" }).waitFor();
  assert.equal(await page.locator("#tables table").count(), 2);
  const contents = page.getByRole("button", { name: "Contents", exact: true });
  const outline = page.locator("#menu");
  assert.ok(await contents.isHidden());
  await page.setViewportSize({ width: 969, height: 960 });
  await contents.waitFor();
  assert.ok(await outline.isHidden());
  const articleTop = () => page.locator("#tables").evaluate(el => el.getBoundingClientRect().top);
  const beforeMenu = await articleTop();
  // Click at the sticky button's visible position. Locator.click() can first
  // scroll the header itself into the page's padded anchor area.
  const toggle = await contents.boundingBox();
  assert.ok(toggle);
  const clickToggle = () => page.mouse.click(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
  await clickToggle();
  assert.ok(await outline.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight));
  assert.equal(await articleTop(), beforeMenu);
  await clickToggle();
  assert.ok(await outline.isHidden());
  assert.equal(await articleTop(), beforeMenu);
  await contents.press("Enter");
  await outline.waitFor();
  await page.keyboard.press("Escape");
  await outline.waitFor({ state: "hidden" });
  await clickToggle();
  await page.mouse.click(955, 280);
  assert.ok(await outline.isHidden());
  await clickToggle();
  await page.locator('#menu a[href="#routing"]').click();
  await page.waitForURL(base + "development#routing");
  assert.ok(await outline.isHidden());
  await page.setViewportSize({ width: 1280, height: 900 });
  await outline.waitFor();
  assert.ok(await contents.isHidden());
  await page.locator("#shop-preview").scrollIntoViewIfNeeded();
  const finished = page.frameLocator("#shop-preview");
  await finished.getByText("Ava Ellis").waitFor();
  await page.getByRole("button", { name: "GET /api/customers" }).click();
  assert.match(await page.locator("#shop-result .shop-source pre:visible").innerText(), /Ava Ellis/);
  await finished.getByRole("group", { name: "/admin/auth" }).getByRole("link", { name: "Users" }).click();
  await finished.getByText("Noah Silva").waitFor();
  await page.getByRole("button", { name: "GET /api/users" }).waitFor();
  assert.match(await page.locator("#shop-result .shop-source pre:visible").innerText(), /Noah Silva/);
  await finished.getByRole("link", { name: "Permissions" }).click();
  await page.locator('[data-source="api/permissions"]').waitFor();
  assert.equal(await page.locator("#open-shop").getAttribute("href"), home + "admin/auth/permissions");
  for (const button of await page.locator("#shop-result .shop-files [data-file]").all()) {
    await button.click();
    const file = (await button.getAttribute("data-file"))!;
    const lines = await page.locator("#shop-result .shop-source pre:visible .line").allTextContents();
    const source = file === "app/index.html" ? "directory.html" : file.replace(/^app\//, "");
    assert.equal(lines.join("\n"), readFileSync(join(site, "examples/development/products", source), "utf8").trimEnd());
  }
  const previousFile = await page.locator("#source-path").textContent();
  const layers = page.locator("#layers-result");
  const helpers = layers.locator(".shop-files details details details");
  assert.deepEqual(await helpers.locator("button span").allTextContents(), ["dom.js", "store.js", "http.js"]);
  await helpers.locator("summary").click();
  assert.ok(await helpers.locator("button").first().isHidden());
  await helpers.locator("summary").click();
  await layers.locator("#layers-preview button").click();
  await layers.getByRole("cell", { name: "Keyboard" }).waitFor();
  await layers.getByRole("button", { name: "GET /api/products" }).click();
  assert.match(await layers.locator("pre:visible").innerText(), /Keyboard/);
  for (const button of await layers.locator("[data-file]").all()) {
    await button.click();
    const file = (await button.getAttribute("data-file"))!;
    const lines = await layers.locator("pre:visible .line").allTextContents();
    assert.equal(lines.join("\n"), readFileSync(join(site, "examples/development", file), "utf8").trimEnd());
  }
  assert.equal(await page.locator("#source-path").textContent(), previousFile);
  const productDemo = page.locator("#products-demo");
  const load = productDemo.getByRole("button", { name: "Load", exact: true });
  assert.equal(await productDemo.locator("tbody tr").count(), 0);
  await load.click();
  await productDemo.getByText("Keyboard").waitFor();
  assert.equal(await productDemo.locator("tbody tr").count(), 3);
  await page.route(productUrl, route => route.fulfill({
    json: [{ name: "<b>Mouse</b>", price: 24.5, stock: 0 }],
  }), { times: 1 });
  await load.click();
  await productDemo.getByText("<b>Mouse</b>").waitFor();
  assert.equal(await productDemo.locator("tbody tr").count(), 1);
  assert.deepEqual(await productDemo.locator("td").allTextContents(), ["<b>Mouse</b>", "$24.50", "0"]);
  const lookup = page.locator("#email-demo");
  await lookup.getByText("maya@example.org", { exact: true }).click();
  await lookup.getByText("search · maya@example.org", { exact: true }).waitFor();
  await lookup.getByText("noah@example.org", { exact: true }).click();
  await lookup.locator("output").filter({ hasText: "Noah Silva" }).waitFor();
  assert.match(await lookup.locator("ol").innerText(), /abort · maya@example.org/);
  await lookup.getByRole("button", { name: "Clear" }).click();
  assert.equal(await lookup.locator("input").inputValue(), "");
  const finalSearch = page.locator("#core-demo");
  await finalSearch.getByText("noah@example.org", { exact: true }).click();
  await finalSearch.locator(".completed").filter({ hasText: "1" }).waitFor();
  await finalSearch.getByText("maya@example.org", { exact: true }).click();
  await finalSearch.getByText("search · maya@example.org", { exact: true }).waitFor();
  await finalSearch.getByRole("button", { name: "Close search" }).click();
  assert.equal(await finalSearch.locator("input").count(), 0);
  await finalSearch.getByRole("button", { name: "Open search" }).click();
  assert.equal(await finalSearch.locator(".completed").textContent(), "0");
  const coreExplorer = page.locator("#core-files");
  await coreExplorer.locator('[data-file="framework/core/src/engine.ts"]').click();
  const engineLines = await coreExplorer.locator("pre:visible .line").allTextContents();
  assert.equal(engineLines.join("\n"), readFileSync(join(site, "../../framework/core/src/engine.ts"), "utf8").trimEnd());
  const review = page.locator("#routed-result");
  assert.equal(await review.locator(".shop-files > details").count(), 1);
  for (const file of ["app.js", "core/helpers/router.js"]) {
    const code = review.locator(`pre[data-source="routed/${file}"]`);
    assert.equal(await code.locator(".added").count(), 0);
    assert.ok(await code.locator(".line span").count() > 0);
  }
  await page.locator("#shop-router .layout-file").click();
  assert.equal(await review.locator("pre:visible").getAttribute("data-source"), "routed/templates/layout.html");
  const engineFile = review.locator('[data-file="routed/core/engine.js"]');
  assert.equal(await engineFile.getAttribute("data-change"), "M");
  await engineFile.click();
  const additions = await review.locator("pre:visible .added").allTextContents();
  assert.equal(additions.length, 3);
  for (const line of additions) assert.match(line, /router/);
  const source = review.locator("pre:visible");
  assert.equal(await review.locator('[data-file="routed/core/helpers/router.js"]').getAttribute("data-change"), "A");
  assert.equal(await review.locator('[data-file="routed/core/helpers/http.js"]').getAttribute("data-change"), "M");
  await review.locator('[data-file="routed/core/helpers/http.js"]').click();
  assert.match(await source.locator(".added").allTextContents().then(lines => lines.join("\n")), /handle.*id, path/);
  assert.equal(await review.locator(".removed, [data-mode]").count(), 0);
  assert.equal((await source.locator(".line").allTextContents()).join("\n"),
    readFileSync(join(site, "examples/development/routed/core/helpers/http.js"), "utf8").trimEnd());
  const routedShop = page.locator("#routed-preview");
  await routedShop.scrollIntoViewIfNeeded();
  await routedShop.getByRole("cell", { name: "Keyboard" }).waitFor();
  await routedShop.getByRole("button", { name: "Administration" }).click();
  for (const [name, field, value] of [["Products", "price", "51.25"], ["Shops", "city", "Paris"]]) {
    await routedShop.locator("aside").getByRole("button", { name }).click();
    await routedShop.getByRole("button", { name: "Edit" }).first().click();
    await routedShop.locator('input[name="' + field + '"]').fill(value);
    await routedShop.getByRole("button", { name: "Save" }).click();
    await routedShop.getByRole("link", { name: "View site" }).click();
    await routedShop.getByRole("cell", { name: value }).waitFor();
    assert.equal(await routedShop.locator("form, aside").count(), 0);
    await page.goBack();
    await routedShop.locator("aside").waitFor();
    const remove = routedShop.getByRole("button", { name: "Remove", exact: true });
    const count = await remove.count();
    await remove.first().click();
    assert.equal(await remove.count(), count - 1);
  }
  await openCoreDraft(page, "en", "#check-in");
  await page.locator("#check-in-lab").waitFor();
  const door = page.locator("#check-in-lab");
  const doorHeight = await door.evaluate(node => node.clientHeight);
  const friday = door.getByRole("button", { name: "Friday first" });
  await friday.click();
  assert.equal(await friday.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await door.locator("tbody td").allTextContents(), ["4", "Waiting", "12", "12"]);
  assert.equal(await door.evaluate(node => node.clientHeight), doorHeight);
  await door.getByRole("button", { name: "Saturday first" }).click();
  assert.deepEqual(await door.locator("tbody td").allTextContents(), ["12", "12", "4", "12"]);
  await page.locator('#check-in a[href="#build"]').click();
  await page.waitForURL(base + "development-core-draft#build");
  const builder = page.locator("#engine-course");
  assert.equal(await builder.locator(".builder").count(), 1);
  assert.ok(await builder.getByRole("button", { name: "Previous step" }).isDisabled());
  for (const [index, source] of programs.entries()) {
    if (index) {
      await builder.getByRole("button", { name: "Next step" }).click();
      await page.waitForURL(base + "development-core-draft#build-" + (index + 1));
    }
    assert.equal(await builder.locator("select").inputValue(), String(index));
    assert.equal((await builder.locator(".line").allTextContents()).join("\n"), source);
    assert.ok(await builder.locator(".line.added").count() > 0);
  }
  await builder.locator("select").selectOption("9");
  assert.equal(await builder.locator("samp").innerText(), "screen 5\nstore 6");
  await builder.getByRole("button", { name: "Next step" }).click();
  assert.equal(await builder.locator("samp").innerText(), "screen 6\nstore 6");
  await builder.getByRole("button", { name: "Show full file" }).click();
  assert.ok(await builder.locator("pre.full").evaluate(node => node.scrollHeight <= node.clientHeight));
  await builder.getByRole("button", { name: "Copy file" }).click();
  await builder.getByRole("button", { name: "Copied" }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), programs[10]);
  await page.goBack();
  assert.equal(await builder.locator("select").inputValue(), "9");
  const engineLesson = page.locator("#engine-walk");
  assert.equal(await engineLesson.locator(".engine-lab").count(), 1);
  const count = engineLesson.locator(".engine-top code");
  for (const [index, call] of ["injectMessage", "this.app(", "this.plugins[", "plugin.handle"].entries()) {
    if (index) await engineLesson.getByRole("button", { name: "Next step" }).click();
    assert.ok((await engineLesson.locator(".line.active").innerText()).includes(call));
    assert.equal(await count.innerText(), index === 3 ? "count = 5" : "count = 4");
  }
  await engineLesson.getByRole("button", { name: "Previous step" }).click();
  assert.equal(await count.innerText(), "count = 4");
  await engineLesson.getByRole("button", { name: /Apply the effect/ }).click();
  await engineLesson.getByRole("button", { name: "Restart" }).click();
  assert.ok(await engineLesson.getByRole("button", { name: "Previous step" }).isDisabled());
  await page.locator('#menu a[href="#state"]').click();
  const counterDemo = page.locator(".counter-demo");
  const counterHeight = await counterDemo.evaluate(node => node.clientHeight);
  await counterDemo.getByRole("button", { name: "+1" }).click();
  assert.equal(await counterDemo.locator(".counter-input code").innerText(), "increment");
  assert.deepEqual(await counterDemo.locator("li code:first-child").allTextContents(), ["store.set", "dom.update"]);
  const [write, update] = (await counterDemo.locator("li code:last-child").allTextContents())
    .map(value => JSON.parse(value));
  assert.equal(write.value.count, 5);
  assert.equal(update.patches[0].text, "5");
  await counterDemo.getByRole("button", { name: "Log count" }).click();
  assert.equal(await counterDemo.locator("output").innerText(), "5");
  assert.deepEqual(await counterDemo.locator("li code:first-child").allTextContents(), ["report.write"]);
  await counterDemo.getByRole("button", { name: "Reset" }).click();
  await counterDemo.getByRole("button", { name: "Reset" }).click();
  assert.equal(await counterDemo.locator("output").innerText(), "4");
  assert.equal(await counterDemo.locator(".empty-effects").innerText(), "[]");
  assert.equal(await counterDemo.evaluate(node => node.clientHeight), counterHeight);
  await page.locator('#menu a[href="#scope"]').click();
  await page.waitForURL(base + "development-core-draft#scope");
  assert.equal(await page.locator('#menu [aria-current="location"]').innerText(), "Close one card");
  for (const id of ["plugins-ts", "scope-ts", "lifetimes"]) {
    const link = page.locator(`#menu a[href="#${id}"]`);
    await link.click();
    await page.waitForURL(base + "development-core-draft#" + id);
    assert.equal(await link.getAttribute("aria-current"), "location");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await contents.click();
  await page.waitForFunction(() => {
    const menu = document.getElementById("menu")!;
    const bounds = menu.getBoundingClientRect();
    const item = menu.querySelector("[aria-current]")!.getBoundingClientRect();
    return item.height > 0 && item.top >= bounds.top && item.bottom <= bounds.bottom;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("#menu:not([popover])").waitFor();
  const lab = page.locator("#lifetime-lab");
  const labHeight = await lab.evaluate(node => node.clientHeight);
  assert.deepEqual(await lab.locator("tbody strong").allTextContents(), ["Ignored", "Delivered", "—"]);
  for (const [label, delivered] of [
    ["Keep both", ["cards.7", "cards.8"]],
    ["Reopen card 7", ["cards.8", "cards.7"]],
    ["Remove loader", []],
    ["Reinstall loader", ["cards.7"]],
    ["Close card 7", ["cards.8"]],
  ] as const) {
    await lab.getByRole("button", { name: label }).click();
    assert.equal(await lab.locator('[aria-pressed="true"]').innerText(), label);
    assert.deepEqual(await lab.locator("tr.delivered code").allTextContents(), delivered);
    assert.equal(await lab.evaluate(node => node.clientHeight), labHeight);
  }
  await page.locator("#scope-index summary").last().click();
  assert.match(await page.locator("#scope-index pre").last().innerText(), /expect\(reads\).toBe\(0\)/);
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await topics.getByRole("link", { name: "Data flow" }).click();
  assert.equal(page.url(), base + "modules");
  await topics.getByRole("link", { name: "Compiler" }).click();
  await page.waitForURL(home + "docs#part1");
  assert.equal(await page.locator("#decks").count(), 0);
  assert.equal(await header.locator(".lab-toggle, #compiler-labs").count(), 0);
  await page.locator('#menu a[href="#compiler-diagrams"]').click();
  await page.waitForURL(home + "docs#compiler-diagrams");
  const diagram = page.frameLocator("#compiler-diagrams iframe");
  await diagram.locator("#lessons select").selectOption("1");
  await diagram.locator("#next").click();
  assert.equal(await diagram.locator("#scrub").inputValue(), "1");
  assert.equal(await diagram.locator("header.site").isVisible(), false);
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await topics.getByRole("link", { name: "Data flow" }).click();
  assert.equal(page.url(), base + "modules");
  assert.equal(await topics.locator(".on").innerText(), "Data flow");
  await page.goBack();
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await page.goForward();
  assert.equal(await topics.locator(".on").innerText(), "Data flow");
  await overview.click();
  assert.equal(page.url(), home + "docs");
  // Pages uses the UI kit shell for a component URL that has no HTML file.
  await page.route("**/ui-kit/button", (route) =>
    route.fulfill({
      path: join(outDir, "404.html"),
      contentType: "text/html",
      status: 404,
    }),
  );
  await page.goto(home + "ui-kit/button");
  await buttonTitle.waitFor();
  const headerHeights = new Map<number, number>();
  for (const path of pages) {
    const url = home + documentPath(path);
    const response = await page.goto(url);
    assert.equal(response?.status(), 200, url);
    // Terminal history also contains ordinary command output.
    const missing = await page
      .locator("pre:not(#history), [data-listing]")
      .evaluateAll((blocks) =>
        blocks
          .filter(
            (block) =>
              block.textContent?.trim() &&
              !block.querySelector('[class*="tk-"]'),
          )
          .map((block) => block.textContent?.trim().slice(0, 60)),
      );
    assert.deepEqual(
      missing,
      [],
      "Unhighlighted code on " + path + ": " + missing.join(", "),
    );
    const oldLinks = await page.locator("a[href]").evaluateAll((links) =>
      links
        .map(
          (link) => new URL((link as HTMLAnchorElement).href, document.baseURI),
        )
        .filter(
          (url) =>
            url.origin === location.origin && url.pathname.endsWith(".html"),
        )
        .map((url) => url.href),
    );
    assert.deepEqual(oldLinks, [], url);
    const nav = page.locator("header.site");
    assert.equal(
      await nav
        .getByRole("link", { name: "UI kit" })
        .evaluate((a) => (a as HTMLAnchorElement).href),
      home + "ui-kit",
      url,
    );
    assert.equal(
      await nav
        .getByRole("link", { name: "Docs", exact: true })
        .evaluate((a) => (a as HTMLAnchorElement).href),
      home + "docs",
      url,
    );
    assert.equal(
      await page
        .locator("header.site a.brand")
        .evaluate((a) => (a as HTMLAnchorElement).href),
      home,
      url,
    );
    if (path !== "index.html")
      assert.equal(
        await page
          .locator("header.site #site-links a[aria-current=page]")
          .count(),
        1,
        url,
      );
    for (const width of [320, 390, 739, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      if (path !== "devtools.html") {
        const layout = await nav.evaluate((el) => {
          const main = el.querySelector(".site-row")!.getBoundingClientRect();
          const strip = el
            .querySelector(".section-links")!
            .getBoundingClientRect();
          const logo = el.querySelector(".brand")!.getBoundingClientRect();
          const overview = el
            .querySelector(".section-links a")!
            .getBoundingClientRect();
          return {
            height: el.clientHeight,
            stacked: strip.top >= main.bottom,
            aligned: Math.abs(logo.left - overview.left) < 1,
            visible: Array.from(
              el.querySelectorAll(".site-row > a, #site-links a"),
            ).every((link) => {
              const box = link.getBoundingClientRect();
              return (
                (box.width > 0 && box.left >= 0 && box.right <= innerWidth) ||
                (innerWidth <= 750 && link.textContent === "GitHub ↗")
              );
            }),
          };
        });
        if (!headerHeights.has(width)) headerHeights.set(width, layout.height);
        assert.equal(layout.height, headerHeights.get(width), url);
        assert.ok(layout.stacked && layout.visible, url);
        if (width === 1200) assert.ok(layout.aligned, url);
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        url,
      );
    }
  }
  await page.goto(base);
  await page.locator("#framework").waitFor();
  await header.getByRole("link", { name: "DevTools" }).click();
  assert.equal(
    await page.locator("#install ~ .install-grid a[href$='.zip']").count(),
    2,
  );
  const storeLink = page.getByRole("link", { name: "Add to Chrome" });
  const extensionId = process.env.PAVLUS_CHROME_EXTENSION_ID;
  assert.equal(await storeLink.count(), extensionId ? 1 : 0);
  if (extensionId) {
    assert.equal(
      await storeLink.getAttribute("href"),
      `https://chromewebstore.google.com/detail/${extensionId}`,
    );
    assert.equal(await storeLink.getAttribute("target"), "_blank");
  }
  const chromeLink = page.getByRole("link", { name: "Set up for Chrome" });
  const guideDialog = page.getByRole("dialog", { name: "Set up for Chrome" });
  await chromeLink.click();
  await guideDialog.waitFor();
  assert.equal(
    await guideDialog.getByRole("link").getAttribute("href"),
    await page
      .getByRole("link", { name: "Download for Chrome", includeHidden: true })
      .getAttribute("href"),
  );
  assert.match(
    await guideDialog.innerText(),
    /Turn on Developer mode and choose Load unpacked/,
  );
  await page.keyboard.press("Escape");
  await guideDialog.waitFor({ state: "hidden" });
  assert.ok(await chromeLink.evaluate((el) => document.activeElement === el));
  await page.goto(base + "devtools#chrome-setup");
  await guideDialog.waitFor();
  await page.reload();
  await guideDialog.waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(base).origin,
  });
  await guideDialog.getByRole("button", { name: "Copy" }).click();
  await guideDialog.getByRole("button", { name: "Copied" }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "chrome://extensions",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(
    await guideDialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await guideDialog.getByRole("button", { name: "Close" }).click();
  await guideDialog.waitFor({ state: "hidden" });
  await contents.click();
  await page.locator('#tools-menu a[href="#check"]').click();
  assert.ok(await page.locator("#tools-menu").isHidden());
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.locator("#increment").click();
  assert.equal(await page.locator("#count").innerText(), "1");

  // Both panels are real. Only the live counter may change the page store.
  await page.locator("#counter-dock summary").click();
  const live = page.frameLocator("#counter-panel");
  await live.getByRole("button", { name: "Time travel" }).click();
  await live.getByRole("button", { name: "Undo" }).click();
  await page.locator("#count", { hasText: "0" }).waitFor();
  await live.getByRole("button", { name: "Redo" }).click();
  await page.locator("#count", { hasText: "1" }).waitFor();
  await page.locator("#counter-dock summary").click();
  const board = page.locator('[data-tour="board"]');
  await board.getByRole("button", { name: "Card 8", exact: true }).click();
  await board.getByRole("button", { name: /Board · out/ }).click();
  assert.match(await board.locator("pre").innerText(), /card\.8\.saved/);
  await page.locator("#testing ~ .code-example summary").first().click();
  assert.match(
    await page.locator("#testing ~ .code-example pre").first().innerText(),
    /board\.card\.7\.save/,
  );
  const eventMap = page.locator('[data-tour="inventory"]');
  await eventMap.getByRole("button", { name: /editor\.mounted/ }).click();
  await eventMap.getByRole("button", { name: "Isolate flow" }).click();
  assert.equal(await eventMap.locator("button.dim").count(), 2);
  await eventMap.getByRole("button", { name: /dom\.focus/ }).click();
  assert.match(await eventMap.locator("pre").innerText(), /#name/);
  await eventMap.getByRole("button", { name: "Add stock" }).click();
  assert.equal(await eventMap.locator(".registration").count(), 1);
  const fullStack = page.locator('[data-tour="orbit"]');
  const patches = fullStack.locator(".map-stop", { hasText: "dom.patch" });
  assert.equal(await patches.count(), 2);
  await fullStack.getByRole("button", { name: "Save post" }).click();
  assert.equal(await patches.count(), 1);
  assert.match(await patches.innerText(), /Tab 1/);

  // The downloaded files should also open through the standard import path.
  const boardPreview = page.frameLocator("#board-panel");
  await page.locator("#board-panel").scrollIntoViewIfNeeded();
  await boardPreview.getByText("Why?", { exact: true }).waitFor();
  for (const trace of ["inventory", "orbit"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(`a[download="${trace}.json"]`).click(),
    ]);
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      boardPreview
        .getByRole("button", { name: "Open trace", exact: true })
        .click(),
    ]);
    await picker.setFiles(await download.path());
    await boardPreview
      .locator(
        `.entry[title="${trace === "inventory" ? "stockChanged" : "posts.like"}"]`,
      )
      .waitFor();
    const [standalone] = await Promise.all([
      page.waitForEvent("popup"),
      page.locator(`a[href$="?trace=${trace}"]`).click(),
    ]);
    standalone.setDefaultTimeout(4000);
    await standalone.getByText("Offline", { exact: true }).waitFor();
    if (trace === "inventory") {
      await standalone.locator('.entry[title="save"]').click();
      await standalone.locator(".stateField", { hasText: "draft" }).click();
      assert.match(
        await standalone.locator(".writeHistory").innerText(),
        /Field Two/,
      );
      await standalone.getByRole("button", { name: "Previous write" }).click();
      assert.match(
        await standalone.locator(".writeHistory").innerText(),
        /Field One/,
      );
    } else {
      const actions = await standalone
        .getByLabel("Jump to action")
        .textContent();
      assert.match(actions!, /posts\.like/);
      assert.match(actions!, /posts\.save/);
    }
    await standalone.close();
  }
  await page.getByRole("link", { name: "Try the interactive example" }).click();
  await page
    .locator("#panel")
    .getByText("Why?", { exact: true })
    .first()
    .waitFor();
  await page.goto(home);
  await page.locator("#fv-next").click();
  const counter = page.locator(".fv-counter");
  assert.match(await counter.innerText(), /^Step 2 /);
  await page.locator("#fv-play").click();
  await page.waitForFunction(() =>
    document.querySelector(".fv-counter")?.textContent?.startsWith("Step 4 "),
  );
  await page.locator("#fv-dots-g circle").nth(6).click();
  assert.match(await counter.innerText(), /^Step 7 /);
  assert.match(await page.locator("#fv-play").innerText(), /Play/);
  await page.locator("#fv-prev").click();
  assert.match(await counter.innerText(), /^Step 6 /);
  await docs.click();
  const pipeline = page.locator("#part1 .compiler-figure");
  await page.locator('#menu a[href="#part1"]').click();
  assert.equal(
    await page.locator('#menu [aria-current="location"]').textContent(),
    "Compiler pipeline",
  );
  assert.equal(await pipeline.locator(".syntax-node").count(), 4);
  await pipeline.locator("summary").click();
  assert.match(
    await pipeline.locator(".codecard").first().innerText(),
    /function diff/,
  );
  await pipeline.locator("summary").click();
  const data = JSON.parse((await page.locator("#steps-data").textContent())!);
  assert.match(data.text[0].json, /"at": \[0, 0\]/);
  assert.match(data.attributes[0].json, /"at": \[0\]/);
  assert.match(data.events[0].json, /"at": \[0, 1\]/);
  assert.deepEqual(
    data.match.map(({ json }: { json: string }) =>
      JSON.parse(json).map((p: { op: string }) => p.op),
    ),
    [["text"], ["clear", "insert"], ["clear", "insert"]],
  );
  assert.match(data.match[2].json, /Unknown role/);
  assert.deepEqual(
    data.users.map(({ json }: { json: string }) =>
      JSON.parse(json).map((p: { op: string }) => p.op),
    ),
    [["text"], ["move"], []],
  );
  for (const button of await page.locator(".step-btn").all()) {
    await button.click();
    const { ex, step } = await button.evaluate(
      (b) => (b as HTMLElement).dataset,
    );
    const item = data[ex!][step!];
    const output = page.locator(`[data-patches="${ex}"]`);
    assert.equal(await output.textContent(), item.json);
    assert.ok(
      await output.evaluate(
        (el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
      ),
      `Clipped patches in ${ex} step ${step}`,
    );
    assert.equal(
      await page.locator(`[data-label="${ex}"]`).textContent(),
      item.label,
    );
    assert.equal(await button.getAttribute("aria-pressed"), "true");
  }
  const routing = page.locator("#components .codecard").filter({
    hasText: "the routing table",
  });
  assert.match(await routing.innerText(), /routing: Routing<AppState>/);
  for (const width of [1185, 390]) {
    await page.setViewportSize({ width, height: 985 });
    assert.deepEqual(
      await page.locator(".codecard pre:visible").evaluateAll((blocks) =>
        blocks
          .filter((block) => block.scrollWidth > block.clientWidth)
          .map((block) => block.parentElement?.querySelector(".codecard-title")?.textContent),
      ),
      [],
      `Horizontally scrolling examples at ${width}px`,
    );
  }
  assert.deepEqual(
    await page.locator("pre.patches").evaluateAll((blocks) =>
      blocks
        .filter((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)
        .map((el) => el.getAttribute("data-patches")),
    ),
    [],
  );
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.locator('#menu a[href="#keyed-lists"]').click();
  const keyed = page.frameLocator("#keyed-lists iframe");
  await keyed.locator("#scenario").selectOption("edit");
  await keyed.locator("#scrub").fill("3");
  assert.equal(page.url(), home + "docs#keyed-lists");
  assert.equal(await keyed.locator("#scrub").inputValue(), "3");
  assert.equal(await topics.locator(".on").innerText(), "Compiler");
  await page.locator('#menu a[href="#nested-rows"]').click();
  await page.frameLocator("#nested-rows iframe").locator("#scrub").fill("2");
  assert.equal(page.url(), home + "docs#nested-rows");
  assert.equal(await page.locator("#nested-rows a").getAttribute("target"), "_blank");
  assert.equal(await page.locator('#menu [aria-current="location"]').textContent(), "Nested rows");
  await page.goBack();
  assert.equal(page.url(), home + "docs#keyed-lists");
  assert.equal(await keyed.locator("#scrub").inputValue(), "3");
  assert.equal(await docs.getAttribute("aria-current"), "page");
  await guides.click();
  assert.equal(page.url(), base + "guides");
  assert.deepEqual(await lessons.locator("a").allTextContents(), [
    "Quick start",
    "Reading list",
    "Drag and drop",
    "Composition",
    "Routing",
    "Backend",
    "Orbit",
  ]);
  await page.locator("#app button").click();
  assert.equal(await page.locator("#app output").innerText(), "Pages read: 1");
  await lessons.getByRole("link", { name: "Drag and drop" }).click();
  const dragDemo = page.locator(".drag-demo");
  const dragRows = dragDemo.locator("li");
  const firstRow = await dragRows.first().elementHandle();
  await dragRows.first().dragTo(dragRows.last());
  assert.deepEqual(await dragRows.allTextContents(), ["Ben", "Cleo", "Ada"]);
  assert.ok(await dragRows.last().evaluate((el, old) => el === old, firstRow));
  const up = dragRows.last().getByRole("button", { name: "Move up" });
  await up.press("Enter");
  assert.deepEqual(await dragRows.allTextContents(), ["Ben", "Ada", "Cleo"]);
  await dragDemo.getByRole("button", { name: "Reset" }).click();
  await guides.click();
  await page.locator('.learning-path a[href$="/docs/composition"]').click();
  await page.locator("#route .level").first().waitFor();
  assert.equal(await guides.getAttribute("aria-current"), "page");
  assert.equal(await lessons.locator(".on").innerText(), "Composition");
  await page.locator('header a[href$="/docs/guide"]').click();
  await page.locator(".lessons").waitFor();
  await lessons.getByRole("link", { name: "Backend" }).click();
  assert.match(await page.locator("main").innerText(), /GET \/books.json/);
  await lessons.getByRole("link", { name: "Orbit" }).click();
  assert.equal(page.url(), base + "orbit-guide");
  const suffix = "/books/time/notes?sort=newest#setting";
  await page.goto(base + "guide/routing" + suffix);
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
  assert.equal(await lessons.locator(".on").innerText(), "Routing");
  await page.locator('.locale-picker a[lang="ru"]').click();
  await page.waitForURL(home + "ru/docs/guide/routing" + suffix);
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
  await page.goBack();
  assert.equal(page.url(), base + "guide/routing" + suffix);
  await docs.click();
  await topics.getByRole("link", { name: "Compiler" }).click();
  await page.waitForURL(home + "docs#part1");
  // Simulate Pages serving the fallback for an unknown nested route.
  const lesson = base + "guide/routing" + suffix;
  await page.route("**/docs/guide/routing/**", (route) =>
    route.fulfill({
      path: join(outDir, "404.html"),
      contentType: "text/html",
      status: 404,
    }),
  );
  await page.goto(lesson, { waitUntil: "commit" });
  assert.equal(await page.locator("#suffix").inputValue(), suffix);
  assert.equal(page.url(), lesson);
  assert.match(await page.locator(".note.selected").innerText(), /London/);
  await page.goto(home + "ui-kit/templates/dashboard");
  await page
    .getByRole("combobox", { name: "Related files" })
    .selectOption({ label: "blocks/tasks.pavlus" });
  await page.locator(".source-window pre .tk-tag").first().waitFor();
  assert.equal(
    await page.locator(".file-bar span").innerText(),
    "blocks/tasks.pavlus",
  );
  const [archive] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download ZIP" }).click(),
  ]);
  assert.equal(archive.suggestedFilename(), "pavlus-dashboard.zip");
  assert.equal(await archive.failure(), null);
  assert.deepEqual(errors, []);
  console.log(
    "Published pages, mobile layouts, patch output, flow controls and nested navigation passed.",
  );
} finally {
  await browser.close();
  await server?.close();
  rmSync(outDir, { recursive: true, force: true });
}
