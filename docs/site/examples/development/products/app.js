const app = document.getElementById("app");
const button = document.createElement("button");
button.textContent = "Load products";
const result = document.createElement("div");
result.setAttribute("aria-live", "polite");
app.append(button, result);

button.addEventListener("click", async () => {
  button.disabled = true;
  result.textContent = "Loading products…";

  try {
    const response = await fetch(app.dataset.url);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const products = await response.json();

    const table = document.createElement("table");
    const header = table.createTHead().insertRow();
    for (const label of ["Name", "Price", "Stock"]) {
      const column = document.createElement("th");
      column.textContent = label;
      header.append(column);
    }

    const body = table.createTBody();
    for (const product of products) {
      const row = body.insertRow();
      row.insertCell().textContent = product.name;
      row.insertCell().textContent = "$" + product.price.toFixed(2);
      row.insertCell().textContent = product.stock;
    }
    result.replaceChildren(table);
  } catch {
    result.textContent = "Could not load products. Try again.";
  } finally {
    button.disabled = false;
  }
});
