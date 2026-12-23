import { Store } from "./core/helpers/store.js";
import { run } from "./core/engine.js";
import { Router } from "./core/helpers/router.js";
import { Http } from "./core/helpers/http.js";
import { Dom } from "./core/helpers/dom.js";
import { Application } from "./app.js";

export function start(root) {
  const router = new Router("shop");
  const store = new Store();
  const app = new Application(store, path => router.urlFor(path));
  const next = run(message => app.handle(message), {
    router,
    store,
    http: new Http(root.dataset.url),
    dom: new Dom(root),
  });
  next({ id: "init" });
  return () => router.dispose();
}
