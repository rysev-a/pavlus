import { start } from "./routes.js";
import { createTable } from "./table.js";

const panel = document.querySelector(".panel");
const results = panel.querySelector(".results");
const drafts = new Map();

function heading(title, area, path) {
  panel.className = "panel " + area;
  panel.querySelector(".area").textContent =
    area === "admin" ? "Administration" : "Public catalog";
  panel.querySelector("h1").textContent = title;
  panel.querySelector(".path").textContent = path + location.search;
}

function message(text) {
  const notice = document.createElement("p");
  notice.className = "notice";
  notice.textContent = text;
  results.replaceChildren(notice);
}

function button(label, click) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", click);
  return node;
}

function table(items, columns) {
  const name = document.querySelector("a[aria-current]").dataset.table;
  const rows = drafts.get(name) ?? new Map(items.map((item, i) => [String(i + 1), item]));
  // The sample API always returns at least one row, even after local deletions.
  const fields = Object.keys(items[0]);

  function open(search) {
    history.pushState(null, "", location.pathname + search);
    panel.querySelector(".path").textContent = location.pathname + search;
    draw();
  }

  function commit() {
    drafts.set(name, rows);
    open("");
  }

  function draw() {
    const query = new URLSearchParams(location.search);
    if (query.has("new")) return form(null);
    if (query.has("edit")) return form(query.get("edit"));

    const grid = createTable([...rows.values()], columns);
    const head = document.createElement("th");
    head.className = "label";
    head.textContent = "Actions";
    grid.tHead.rows[0].append(head);
    let index = 0;
    for (const [id, item] of rows) {
      const cell = grid.tBodies[0].rows[index++].insertCell();
      cell.className = "field actions";
      cell.append(button("Edit row", () => open("?edit=" + id)));
      if (name === "products") {
        cell.append(button("Restock +1", () => {
          item.stock++;
          drafts.set(name, rows);
          draw();
        }));
      }
      const remove = button("Delete row", () => {
        rows.delete(id);
        drafts.set(name, rows);
        draw();
      });
      remove.className = "remove";
      cell.append(remove);
    }
    const frame = document.createElement("div");
    frame.className = "table-frame";
    frame.append(button("Create record", () => open("?new")), grid);
    results.replaceChildren(frame);
  }

  function form(id) {
    const item = rows.get(id);
    if (id !== null && !item) {
      message("Record not found");
      results.append(button("Back to list", () => open("")));
      return;
    }
    const node = document.createElement("form");
    const title = document.createElement("h2");
    title.textContent = item ? "Edit record" : "Create record";
    node.append(title);
    const inputs = fields.map((key, index) => {
      const label = document.createElement("label");
      label.textContent = columns[index].label;
      const input = document.createElement("input");
      input.required = true;
      if (typeof items[0][key] === "number") {
        input.type = "number";
        input.min = key === "rating" ? "1" : "0";
        if (key === "rating") input.max = "5";
        input.step = key === "price" ? "0.01" : "1";
      } else if (key === "email") input.type = "email";
      else input.pattern = ".*\\S.*";
      input.value = item?.[key] ?? "";
      label.append(input);
      node.append(label);
      return input;
    });
    const save = document.createElement("button");
    save.textContent = "Save";
    node.append(save, button("Cancel", () => open("")));
    node.addEventListener("submit", event => {
      event.preventDefault();
      const record = {};
      inputs.forEach((input, index) => {
        record[fields[index]] = input.type === "number" ? input.valueAsNumber : input.value.trim();
      });
      rows.set(id ?? crypto.randomUUID(), record);
      commit();
    });
    results.replaceChildren(node);
    inputs[0].focus({ preventScroll: true });
  }

  draw();
}

start({ heading, message, table });
