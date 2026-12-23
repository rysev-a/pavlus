import { app } from "./app.js";
import { run } from "./core/engine.js";
import { Dom } from "./core/helpers/dom.js";
import { Store } from "./core/helpers/store.js";
import { Http } from "./core/helpers/http.js";

export function start(root) {
  const dom = new Dom(root);
  const store = new Store();
  const http = new Http(root.dataset.url);
  const next = run(app, { dom, store, http });
  next({ id: "init" });
  return () => root.replaceChildren();
}
