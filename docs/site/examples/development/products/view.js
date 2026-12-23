import { start } from "./routes.js";
import { createTable } from "./table.js";

const panel = document.querySelector(".panel");
const results = panel.querySelector(".results");

function heading(title, area, path) {
  panel.className = "panel " + area;
  panel.querySelector(".area").textContent =
    area === "admin" ? "Administration" : "Public catalog";
  panel.querySelector("h1").textContent = title;
  panel.querySelector(".path").textContent = path;
}

function message(text) {
  const notice = document.createElement("p");
  notice.className = "notice";
  notice.textContent = text;
  results.replaceChildren(notice);
}

function table(items, columns) {
  const frame = document.createElement("div");
  frame.className = "table-frame";
  frame.append(createTable(items, columns));
  results.replaceChildren(frame);
}

start({ heading, message, table });
