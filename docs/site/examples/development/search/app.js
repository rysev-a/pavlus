import { template as search } from "./templates/search.js";
import { template as log } from "./templates/log.js";

export class Application {
  constructor(store, labels) {
    this.store = store;
    this.labels = labels;
  }

  handle({ id, payload }) {
    if (id === "init") return this.init();
    if (id === "input") return this.input(payload);
    if (id === "choose") return [
      { type: "dom", payload: { op: "value", target: "input", value: payload } },
      ...this.input(payload),
    ];
    if (id === "search") return this.search(payload);
    if (id === "result") return this.show(payload ? "found" : "missing", payload);
    if (id === "failed") return this.show("failed");
    return [];
  }

  init() {
    return [
      this.set("entries", []),
      this.set("pending", null),
      this.replace(search(this.labels)),
    ];
  }

  input(value) {
    const email = value.trim().toLowerCase();
    const effects = [
      { type: "timer", payload: { op: "clear" } },
      { type: "http", payload: { op: "abort" } },
      ...this.show(email ? "waiting" : "idle"),
    ];
    if (email) effects.push({
      type: "timer", payload: { op: "start", message: { id: "search", payload: email } },
    });
    return effects;
  }

  search(email) {
    return [
      ...this.show("loading", null, email),
      { type: "http", payload: { op: "find", id: "result", email } },
    ];
  }

  show(status, user = null, email = null) {
    const text = user ? user.name : this.labels[status];
    const entries = [...this.store.entries];
    if (this.store.pending && (status === "waiting" || status === "idle")) {
      entries.unshift({ text: "abort · " + this.store.pending });
    }
    let event = status;
    if (status === "loading") event = "search · " + email;
    if (status === "waiting") event = "debounce · 350 ms";
    if (user) event = "found · " + user.name;
    entries.unshift({ text: event });
    const recent = entries.slice(0, 4);
    return [
      this.set("pending", email),
      this.set("entries", recent),
      this.replace([text], "output"),
      this.replace(log({ entries: recent }), "ol"),
    ];
  }

  set(key, data) {
    return { type: "store", payload: { key, data } };
  }

  replace(nodes, target) {
    return { type: "dom", payload: { op: "replaceChildren", target, nodes } };
  }
}
