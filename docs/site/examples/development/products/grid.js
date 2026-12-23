export function createTable(items, columns) {
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();

  for (const column of columns) {
    const th = document.createElement("th");
    th.textContent = column.label;
    header.append(th);
  }

  const body = table.createTBody();
  for (const item of items) {
    const row = body.insertRow();
    for (const column of columns) {
      row.insertCell().textContent = column.value(item);
    }
  }
  return table;
}

export const productColumns = [
  { label: "Name", value: product => product.name },
  { label: "Price", value: product => "$" + product.price.toFixed(2) },
  { label: "Stock", value: product => product.stock },
];

export const shopColumns = [
  { label: "Shop", value: shop => shop.name },
  { label: "City", value: shop => shop.city },
  { label: "Email", value: shop => shop.email },
];
