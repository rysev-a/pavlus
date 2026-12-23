import { createTable, productColumns, shopColumns } from "./grid.js";

function mountTable(root, label, columns) {
  const button = document.createElement("button");
  button.textContent = label;
  const result = document.createElement("div");
  result.setAttribute("aria-live", "polite");
  root.append(button, result);

  button.addEventListener("click", async () => {
    button.disabled = true;
    result.textContent = "Loading data…";
    try {
      const response = await fetch(root.dataset.url);
      if (!response.ok) throw new Error("HTTP " + response.status);
      const items = await response.json();
      result.replaceChildren(createTable(items, columns));
    } catch {
      result.textContent = "Could not load this table. Try again.";
    } finally {
      button.disabled = false;
    }
  });
}

const products = document.getElementById("product-table");
mountTable(products, "Load products", productColumns);

const shops = document.getElementById("shop-table");
mountTable(shops, "Load shops", shopColumns);
