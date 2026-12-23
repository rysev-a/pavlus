import { start as startCore } from "../examples/development/core/main.js";
import { start } from "../examples/development/search/main.js";

export function emailSearch(root: HTMLElement, launch = start) {
  const users = [
    { name: "Maya Chen", email: "maya@example.org" },
    { name: "Noah Silva", email: "noah@example.org" },
  ];
  const ru = document.documentElement.lang === "ru";
  const labels = ru
    ? { idle: "Введите адрес", waiting: "Пауза 350 мс", loading: "Идёт поиск…", missing: "Пользователь не найден", failed: "Ошибка запроса" }
    : { idle: "Enter an address", waiting: "Waiting 350 ms", loading: "Searching…", missing: "User not found", failed: "Request failed" };

  const copy = {
    ...labels,
    inputId: root.id + "-input",
    counter: launch === start ? null : (ru ? "Получено ответов" : "Replies received"),
    title: ru ? "Поиск пользователя по электронной почте" : "Find a user by email",
    samples: [
      ...users.map(({ email }) => ({ email, label: email })),
      { email: "", label: ru ? "Очистить" : "Clear" },
    ],
  };
  // Local data keeps typed addresses in the browser.
  function find(email: string, signal: AbortSignal) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        signal.removeEventListener("abort", cancel);
        resolve(users.find(user => user.email === email));
      }, email === users[0].email ? 3000 : 500);
      function cancel() {
        clearTimeout(timeout);
        reject(signal.reason);
      }
      signal.addEventListener("abort", cancel, { once: true });
    });
  }

  return launch(root, copy, find);
}

export function coreSearch(root: HTMLElement) {
  const panel = root.querySelector<HTMLElement>("#core-preview")!;
  const toggle = root.querySelector<HTMLButtonElement>("button")!;
  const stopped = root.querySelector<HTMLElement>(".search-stopped")!;
  let stop: (() => void) | undefined = emailSearch(panel, startCore);
  function toggleSearch() {
    if (stop) {
      stop();
      stop = undefined;
    } else {
      stop = emailSearch(panel, startCore);
    }
    panel.hidden = !stop;
    stopped.hidden = Boolean(stop);
    toggle.setAttribute("aria-expanded", String(Boolean(stop)));
  }
  toggle.addEventListener("click", toggleSearch);
  return () => {
    toggle.removeEventListener("click", toggleSearch);
    stop?.();
  };
}
