import type { EngineHandle } from "@pavlus/client";
import books from "../examples/reading-list/public/books.json" with {
  type: "json",
};
import { openBook, openShelf } from "../examples/reading-list/start.ts";
import { sectionRouter } from "../frontend/section-router.ts";
import { messageHistory } from "../frontend/history.ts";
import { introduction } from "../frontend/intro.ts";

import { all, byId, sourceTabs } from "./lesson-ui.ts";

// Only the transport changes in the guide. The HTTP plugin still handles
// status codes, dispatches replies and ignores requests from a disposed app.
const fetchExample: typeof fetch = async () => {
  const fail = byId<HTMLInputElement>("fail");
  const error = fail.checked;
  fail.checked = false;
  await new Promise((resolve) => setTimeout(resolve, 450));
  return error
    ? Response.json({}, { status: 503, statusText: "Unavailable" })
    : Response.json(books);
};

function tutorial() {
  let engine: EngineHandle;
  const target = byId("app");
  const title = document.title;
  const history = messageHistory(byId("history"));
  const chapters = all("[data-id]");
  const links = all<HTMLAnchorElement>(".lessons a");
  const chooser = byId<HTMLSelectElement>("chapter-select");
  const prev = byId<HTMLAnchorElement>("prev");
  const next = byId<HTMLAnchorElement>("next");
  let chapter = chapters[0];

  function start() {
    engine?.dispose();
    target.replaceChildren();
    const mode = chapter.dataset.mode;
    byId("failure").hidden = mode !== "catalog";
    byId<HTMLInputElement>("fail").checked = false;
    history.clear();
    engine =
      mode === "book"
        ? openBook(target, history.observe)
        : openShelf(target, mode === "catalog", history.observe, fetchExample);
  }
  const navigate = sectionRouter((hash, initial) => {
    const index = Math.max(
      0,
      links.findIndex((a) => a.hash === hash),
    );
    chapter = chapters[index];
    chooser.selectedIndex = index;
    for (const section of chapters) section.hidden = section !== chapter;
    links.forEach((link, i) => {
      if (i === index) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
    const caption = (i: number) => links[i].textContent;
    prev.href = links[index - 1]?.hash ?? "guides.html";
    prev.textContent = `← ${index ? caption(index - 1) : "Quick start"}`;
    next.href = links[index + 1]?.hash ?? "composition/index.html";
    next.textContent = `${links[index + 1] ? caption(index + 1) : "Composition"} →`;
    byId<HTMLDetailsElement>("history").open = index > 0;
    sourceTabs(chapter);
    start();
    document.title = `${caption(index)} · ${title}`;
    if (!initial) {
      chapter.querySelector("h2")?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  });
  chooser.onchange = () => navigate(chooser.value);
  byId("restart").onclick = start;
}
const lab = document.querySelector(".intro-lab");
if (lab) introduction(lab);
else tutorial();
