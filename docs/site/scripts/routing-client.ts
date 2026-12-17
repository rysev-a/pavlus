import { Component, matchRoute, type Route } from "@pavlus/client";
import { mountGuide } from "../examples/reading-list/routing/mount.ts";
import { Guide } from "../examples/reading-list/routing/routes.ts";
import { byId, sourceTabs } from "./lesson-ui.ts";
import { initial, prefix, startLocation, withinLesson } from "./route-host.ts";

const exercises = [
  [
    "Path parameter",
    "Change just the book ID from garden to time. Keep the same /books/ prefix.",
    "/books/time",
    "The book changed. The same /books/:id pattern captured time.",
  ],
  [
    "Nested page",
    "Open Notes for The Time Machine. Add a path segment after the book ID.",
    "/books/time/notes",
    "Book matched /notes inside its own outlet.",
  ],
  [
    "Query string",
    "Keep those notes open. Set the sort query parameter to newest.",
    "/books/time/notes?sort=newest",
    "The same notes page now lists the newest note first.",
  ],
  [
    "Fragment",
    "Keep the sort order and add the fragment setting to highlight that note.",
    "/books/time/notes?sort=newest#setting",
    "The hash selects the setting note. The query still controls the order.",
  ],
  [
    "Fallback",
    "Try an unknown section called reviews under the same book. Remove the query and fragment.",
    "/books/time/reviews",
    "The book still matches. Its * entry catches the unknown section.",
  ],
];
const field = byId<HTMLTextAreaElement>("suffix");
const practice = byId<HTMLSelectElement>("practice");
const next = byId<HTMLButtonElement>("advance");
const hint = byId<HTMLButtonElement>("hint");
const feedback = byId("feedback");
const router = startLocation();
const guide = new Guide(prefix);
let current = "";

function hintFor(target: string) {
  const actual = new URL(prefix + current, location.href);
  const expected = new URL(prefix + target, location.href);
  if (actual.pathname !== expected.pathname) {
    if (!current.startsWith("/books/time"))
      return "Start with /books/time to select The Time Machine.";
    return expected.pathname.endsWith("/time")
      ? "End the path after the book ID."
      : "Check the segment after /books/time/. It should be " +
          expected.pathname.split("/").pop() +
          ".";
  }
  if (actual.search !== expected.search) {
    return expected.search
      ? "The path matches. Add ?sort=newest before the fragment."
      : "The path matches. Remove the query string.";
  }
  return expected.hash
    ? "Add #setting at the end of the URL."
    : "Remove the fragment after the path.";
}

function feedbackForAddress(attempted = false) {
  const task = exercises[practice.selectedIndex];
  const solved = task && current === task[2];
  feedback.classList.toggle("solved", Boolean(solved));
  feedback.textContent = solved
    ? "✓ " + task[3]
    : task
      ? attempted
        ? hintFor(task[2])
        : "Edit the path and press Enter, or use the live app."
      : "Try any book ID, path, query or fragment.";
  next.hidden = !task;
  next.textContent =
    practice.selectedIndex === exercises.length - 1
      ? "Explore freely →"
      : "Next exercise →";
}

function chooseTask() {
  const task = exercises[practice.selectedIndex];
  byId("instruction").textContent =
    task?.[1] ??
    "Explore any address under the fixed prefix. Watch the route fields below.";
  hint.hidden = !task;
  field.value = current;
  feedbackForAddress();
}

function element(tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

// Use the same matcher and the same component instances as +outlet.
// Each match hands its remaining route to the next level.
function inspect(route: Route) {
  const path = route.path.slice(prefix.length) || "/";
  current = path + route.search + route.hash;
  field.value = current;
  const list = byId("match-list");
  list.replaceChildren();
  let parent: Component = guide;
  let child = route;
  const names = ["Guide", "Library", "Book"];
  for (const name of names) {
    if (!parent.routing) break;
    const match = matchRoute(parent.routing, child);
    if (!match) break;
    child = match.route;
    const row = document.createElement("div");
    row.append(
      element("b", name),
      element("code", match.pattern),
      element("span", "→"),
      element("code", child.path),
    );
    list.append(row);
    if (!(match.spec.component instanceof Component)) break;
    parent = match.spec.component;
  }
  const fields = byId("fields");
  fields.replaceChildren();
  for (const [key, value] of [
    ["base", child.base],
    ["path", child.path],
    ["params", JSON.stringify(child.params)],
    ["search", child.search],
    ["hash", child.hash],
  ]) {
    fields.append(
      element("code", "route." + key),
      element("code", value || '""'),
    );
  }
  feedbackForAddress(true);
}

byId("prefix").textContent = prefix;
exercises.forEach(([name], i) =>
  practice.add(new Option(`${i + 1} / ${exercises.length} · ${name}`)),
);
practice.add(new Option("Free practice"));
function beginTask() {
  const index = practice.selectedIndex;
  if (index < exercises.length)
    go(index === 0 ? initial : exercises[index - 1][2]);
  chooseTask();
  field.focus();
}
practice.onchange = beginTask;
next.onclick = () => {
  practice.selectedIndex++;
  beginTask();
};
hint.onclick = () => {
  field.value = exercises[practice.selectedIndex][2];
  field.focus();
  field.select();
};
sourceTabs(byId("route-source"));
const app = mountGuide(byId("outlet"), guide, inspect, router);
if (current !== initial) {
  const matched = exercises.findIndex((task) => task[2] === current);
  practice.selectedIndex = matched < 0 ? exercises.length : matched;
}
function go(value: string) {
  let suffix: string;
  try {
    suffix = withinLesson(value);
  } catch (e) {
    feedback.classList.remove("solved");
    feedback.textContent = (e as Error).message;
    field.focus();
    return;
  }
  if (suffix === current) {
    field.value = current;
    feedbackForAddress(true);
    return;
  }
  app.dispatch({ id: "library.navigate", payload: suffix });
}
field.onkeydown = (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    go(field.value);
  }
};
field.oninput = () => {
  feedback.classList.remove("solved");
  feedback.textContent = "Press Enter or Go to open this URL.";
};
byId("address").onsubmit = (e) => {
  e.preventDefault();
  go(field.value);
};
byId("reset-route").onclick = () => {
  practice.selectedIndex = 0;
  beginTask();
};
chooseTask();
