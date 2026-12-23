// Run with node framework/core/examples/01-counter.ts
import { Engine, type Message } from "@pavlus/core";

// 1. The application decides what should happen.
function counter(message: Message) {
  const count = Number(message.injected?.store);
  if (message.id !== "increment") return [];
  return [{ plugin: "store", type: "set", value: count + 1 }];
}

// 2. Only the store changes the count.
let count = 4;
const store = {
  injectMessage: () => count,
  handle(effect: { value: number }) {
    count = effect.value;
  },
};

// 3. The engine calls counter(message), then store.handle(effect).
const engine = new Engine(counter, { store });
engine.dispatch({ id: "increment" });
console.log(count); // 5
