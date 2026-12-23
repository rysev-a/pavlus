import { Engine } from "@pavlus/core";

function printer(prefix) {
  return {
    handle(effect) {
      console.log(prefix, effect.value);
    },
  };
}

function app(message) {
  if (message.id !== "saved") return [];
  return [{ plugin: "audit", type: "write", value: message.payload }];
}

const engine = new Engine(app, {
  report: printer("Report"),
  audit: printer("Audit"),
});
engine.dispatch({ id: "saved", payload: 5 }); // Audit 5
