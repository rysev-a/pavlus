import { columns } from "./columns.js";

export function start(view) {
  const links = Array.from(document.querySelectorAll("a[data-table]"));
  let pending;

  async function showPage() {
    pending?.abort();
    const path = location.pathname.replace(/\/$/, "");
    const link = links.find(item => item.pathname === path);
    if (!link) return view.message("Page not found");

    for (const item of links) item.removeAttribute("aria-current");
    link.setAttribute("aria-current", "page");
    document.title = link.textContent;
    view.heading(link.textContent, link.dataset.area, path);
    view.message("Loading data…");

    pending = new AbortController();
    const { signal } = pending;
    try {
      const response = await fetch(link.dataset.url, { signal });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const rows = await response.json();
      if (!signal.aborted) view.table(rows, columns[link.dataset.table]);
    } catch {
      if (!signal.aborted) view.message("Could not load this table. Try again.");
    }
  }

  for (const link of links) {
    link.addEventListener("click", event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.search || link.pathname !== location.pathname.replace(/\/$/, "")) {
        history.pushState(null, "", link.href);
      }
      showPage();
    });
  }

  window.addEventListener("popstate", showPage);
  showPage();
}
