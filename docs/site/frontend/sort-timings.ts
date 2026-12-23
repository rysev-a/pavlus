// Sort the server-rendered rows by unrounded medians. Keep each table's
// selection independent, including tables in collapsed size panels.
for (const table of document.querySelectorAll<HTMLTableElement>(
  "table.sort-timings",
)) {
  const body = table.tBodies[0];
  const headers = table.tHead!.querySelectorAll<HTMLTableCellElement>("th");
  for (const header of headers) {
    const button = header.querySelector("button");
    button?.addEventListener("click", () => {
      const col = header.cellIndex;
      const duration = (row: HTMLTableRowElement) =>
        Number(row.cells[col].dataset.ms);
      const rows = Array.from(body.rows).sort(
        (a, b) => duration(a) - duration(b),
      );
      body.append(...rows);
      for (const other of headers) other.removeAttribute("aria-sort");
      header.setAttribute("aria-sort", "ascending");
    });
  }
}
