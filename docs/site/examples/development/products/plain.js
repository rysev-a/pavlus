import { start } from "./routes.js";
import { createTable } from "./grid.js";

const result = document.getElementById("result");

function heading(title, area, path) {
  document.querySelector("h1").textContent = title;
  document.getElementById("path").textContent = path;
}

function message(text) {
  result.textContent = text;
}

function table(items, columns) {
  result.replaceChildren(createTable(items, columns));
}

start({ heading, message, table });
