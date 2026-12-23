// Run with node framework/core/examples/02-replies.ts
import { Engine, type Dispatch, type Message } from "@pavlus/core";

function counter(message: Message) {
  const count = Number(message.injected?.store);
  switch (message.id) {
    case "addTwo":
      return [
        {
          plugin: "store",
          type: "set",
          value: count + 1,
          onSuccess: "logCount",
        },
        { plugin: "store", type: "set", value: count + 2, onSuccess: "paint" },
      ];
    case "logCount":
      return [{ plugin: "log", type: "write", value: count }];
    case "paint":
      return [{ plugin: "view", type: "show", value: count }];
    default:
      return [];
  }
}

let count = 4;
const store = {
  injectMessage: () => count,
  handle(effect: { value: number; onSuccess?: string }, dispatch: Dispatch) {
    if (count === effect.value) return;
    count = effect.value;
    console.log("write", count);
    if (effect.onSuccess) dispatch({ id: effect.onSuccess });
  },
};

const log = {
  handle(effect: { value: number }) {
    console.log("log", effect.value);
  },
};

const view = {
  handle(effect: { value: number }) {
    console.log("show", effect.value);
  },
};

const engine = new Engine(counter, { store, log, view });
engine.dispatch({ id: "addTwo" });
// write 5 → write 6 → log 6 → show 6
