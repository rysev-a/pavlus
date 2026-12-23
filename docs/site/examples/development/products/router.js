import { createTable, productColumns, shopColumns } from "./grid.js";

const pages = [
  {
    link: document.querySelector('a[href="products"]'),
    columns: productColumns,
  },
  {
    link: document.querySelector('a[href="shops"]'),
    columns: shopColumns,
  },
];
const result = document.getElementById("result");

function currentPath() {
  return location.pathname.replace(/\/$/, "");
}

let pending;

function showPage() {
  pending?.abort();
  const path = currentPath();
  const page = pages.find(item => item.link.pathname === path);

  for (const item of pages) item.link.removeAttribute("aria-current");
  document.getElementById("path").textContent = path;
  const title = page ? page.link.textContent : "Page not found";
  document.querySelector("h1").textContent = title;
  document.title = title;
  if (!page) {
    result.replaceChildren();
    return;
  }
  page.link.setAttribute("aria-current", "page");
  pending = new AbortController();
  loadTable(page, pending.signal);
}

async function loadTable(page, signal) {
  result.textContent = "Loading data…";
  try {
    const response = await fetch(page.link.dataset.url, { signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const rows = await response.json();
    if (!signal.aborted) result.replaceChildren(createTable(rows, page.columns));
  } catch {
    if (!signal.aborted) result.textContent = "Could not load this table. Try again.";
  }
}

for (const { link } of pages) {
  link.addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.pathname !== currentPath()) {
      history.pushState(null, "", link.href);
    }
    showPage();
  });
}

window.addEventListener("popstate", showPage);
showPage();
