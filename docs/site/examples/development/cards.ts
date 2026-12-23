import type { Dispatch, Message } from "@pavlus/core";
import { HostEngine as Engine, scopeEffect } from "@pavlus/devtools";

function cards(message: Message) {
  if (message.id === "open") {
    return ["7", "8"].map((id) =>
      scopeEffect(
        { plugin: "load", type: "read", id },
        { name: "cards." + id, select: (state) => state },
      ),
    );
  }
  if (message.id === "loaded")
    return [{ plugin: "log", type: "show", value: message.payload }];
  return [];
}

const log = {
  handle(effect: { value: string }) {
    console.log("loaded", effect.value);
  },
};

const engine = new Engine(cards, { log }).start();
const pending = new Map<string, Dispatch>();
const loader = {
  controller: new AbortController(),
  handle(effect: { id: string }, dispatch: Dispatch) {
    pending.set(effect.id, (message) => {
      if (!this.controller.signal.aborted) dispatch(message);
    });
  },
  dispose() {
    this.controller.abort();
    pending.clear();
  },
};
const remove = engine.use("load", loader);

engine.dispatch({ id: "open" });
const seven = pending.get("7")!;
const eight = pending.get("8")!;

engine.releaseScope("cards.7");
seven({ id: "loaded", payload: "7" });
eight({ id: "loaded", payload: "8" }); // loaded 8

remove();
eight({ id: "loaded", payload: "8" }); // ignored

engine.dispatch({ id: "loaded", payload: "9" }); // loaded 9
