import { createApp } from "@pavlus/core";
import { Dom } from "../routed/core/helpers/dom.js";
import { Timer } from "../search/timer.js";
import { Http } from "../search/http.js";
import { Store } from "./store.js";
import { createHandler } from "./app.js";

function connect(module) {
  return {
    init(dispatch) { module.subscribe(dispatch); },
    handle(effect) { module.handle(effect.payload); },
  };
}

export function options(root, labels, find) {
  const store = new Store();
  return {
    app: createHandler(labels),
    plugins: {
      store,
      dom: connect(new Dom(root)),
      timer: connect(new Timer()),
      http: connect(new Http(find)),
    },
    init: { id: "init" },
  };
}

export function start(root, labels, find) {
  const engine = createApp(options(root, labels, find));
  return () => {
    engine.dispatch({ id: "search.close" });
  };
}
