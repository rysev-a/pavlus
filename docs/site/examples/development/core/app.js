import { Application } from "../search/app.js";

export function toEffect({ type, payload }) {
  if (type === "store") return { plugin: "store", type: "set", ...payload };
  return { plugin: type, type: payload.op, payload };
}

export function search(message, labels) {
  if (message.id === "search.close") return closeSearch();
  const app = new Application(message.injected.store, labels);
  return app.handle(message).map(toEffect);
}

export function closeSearch() {
  return [
    { plugin: "timer", type: "clear", payload: { op: "clear" } },
    { plugin: "http", type: "abort", payload: { op: "abort" } },
    { plugin: "dom", type: "replaceChildren", payload: { op: "replaceChildren", nodes: [] } },
  ];
}

export function countResults(message) {
  if (message.id !== "result") return [];
  const completed = message.injected.store.completed + 1;
  return [
    { plugin: "store", type: "set", key: "completed", data: completed },
    { plugin: "dom", type: "replaceChildren",
      payload: { op: "replaceChildren", target: ".completed", nodes: [completed] } },
  ];
}

export function createHandler(labels) {
  return message => [
    ...search(message, labels),
    ...countResults(message),
  ];
}
