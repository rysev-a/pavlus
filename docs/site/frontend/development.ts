import { viewOf } from "@pavlus/client";
import { storeEffector } from "@pavlus/client/plugins/store";
import { mountComponent } from "../shared/mount.ts";
import queueTemplate from "./queue-lab.pavlus";
import { compare, queueStart, queueView } from "./queue-lab.ts";
import { coreSearch, emailSearch } from "./email-search.ts";
import { start as startShop } from "../examples/development/routed/main.js";
import { start } from "../examples/development/layers/main.js";
import "../examples/development/products/app.js";
import "../examples/development/products/tables.js";
import { sectionRouter } from "./section-router.ts";
import { revealSection } from "./outline.ts";
import { shopExplorer } from "./shop-explorer.ts";

// Format inline code after localization so each paragraph translates as a whole.
for (const paragraph of document.querySelectorAll(":is(#shop-router, .advanced) > p")) {
  const text = paragraph.textContent ?? "";
  if (paragraph.childElementCount || !text.includes("`")) continue;
  const parts = text.split(/`([^`]+)`/g);
  paragraph.replaceChildren(...parts.map((part, index) => {
    if (index % 2 === 0) return part;
    const code = document.createElement("code");
    code.translate = false;
    code.textContent = part;
    return code;
  }));
}

mountComponent(
  document.querySelector("#queue-lab")!,
  queueStart,
  viewOf(queueTemplate, { select: queueView(document.documentElement.lang === "ru") })!,
  ({ id }) => {
    if (id !== "live" && id !== "replay") return [];
    const replay = id === "replay";
    return [storeEffector.merge({ replay, runs: compare(replay) })];
  },
);

const stopCore = coreSearch(document.querySelector("#core-demo")!);
if (import.meta.hot) import.meta.hot.dispose(stopCore);

const stopSearch = emailSearch(document.querySelector("#email-demo")!);
if (import.meta.hot) import.meta.hot.dispose(stopSearch);

shopExplorer();
for (const root of document.querySelectorAll(".products-panel")) {
  const dispose = start(root);
  if (import.meta.hot) import.meta.hot.dispose(dispose);
}

const links =
  document.querySelectorAll<HTMLAnchorElement>('#menu a[href^="#"]');
sectionRouter((hash) => {
  for (const link of links) {
    if (link.hash !== (hash || "#engine")) {
      link.removeAttribute("aria-current");
      continue;
    }
    link.setAttribute("aria-current", "location");
    revealSection(link);
  }
});

const preview = document.querySelector("#routed-preview")!;
const observer = new IntersectionObserver(entries => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  observer.disconnect();
  const dispose = startShop(preview);
  if (import.meta.hot) import.meta.hot.dispose(dispose);
});
observer.observe(preview);
if (import.meta.hot) import.meta.hot.dispose(() => observer.disconnect());
