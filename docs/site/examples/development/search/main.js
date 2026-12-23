import { Store } from "../routed/core/helpers/store.js";
import { Dom } from "../routed/core/helpers/dom.js";
import { run } from "./engine.js";
import { Application } from "./app.js";
import { Timer } from "./timer.js";
import { Http } from "./http.js";

export function start(root, labels, find) {
  const store = new Store();
  const app = new Application(store, labels);
  const timer = new Timer();
  const http = new Http(find);
  const next = run(message => app.handle(message), {
    store, dom: new Dom(root), timer, http,
  });
  next({ id: "init" });
  return () => {
    timer.dispose();
    http.dispose();
    root.replaceChildren();
  };
}
