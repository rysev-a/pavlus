import { sections } from "./pages.js";

const menu = document.querySelector(".tabs");
for (const section of sections) {
  const group = document.createElement("div");
  group.className = section.area + "-tabs";
  const prefix = "/" + section.prefix;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", prefix);
  const label = document.createElement("code");
  label.textContent = prefix;
  group.append(label);

  for (const page of section.pages) {
    const link = document.createElement("a");
    link.href = section.prefix + "/" + page.path;
    link.textContent = page.title;
    link.dataset.area = section.area;
    link.dataset.table = page.table;
    link.dataset.url = menu.dataset.url + page.table;
    group.append(link);
  }
  menu.append(group);
}
