export function createTable(items, columns) {
  const table = document.createElement("table");
  table.className = "grid";
  const header = table.createTHead().insertRow();
  header.className = "head-row";
  for (const column of columns) {
    const th = document.createElement("th");
    th.className = "label";
    th.scope = "col";
    th.textContent = column.label;
    header.append(th);
  }

  const body = table.createTBody();
  for (const item of items) {
    const row = body.insertRow();
    row.className = "record";
    for (const column of columns) {
      const cell = row.insertCell();
      cell.className = "field";
      const value = document.createElement("span");
      value.className = "value";
      value.textContent = column.value(item);
      cell.append(value);
    }
  }
  return table;
}
