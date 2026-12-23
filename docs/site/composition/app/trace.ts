import { createApp, type Effect, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import {
  application,
  type Inspect,
  type Level,
  type State,
} from "./modules.ts";
import { appView } from "./views.ts";

export type Scenario = "save" | "fail" | "rename" | "removed";
export type Call = {
  level: Level;
  message: Message;
  state: unknown;
  effects: Effect[];
};
export type Pass = { calls: Call[]; effects: Effect[] };
export type Step = {
  pass: number;
  direction: "capture" | "bubble" | "perform";
  index: number;
};

export async function trace(scenario: Scenario, key: string) {
  const initial: State = {
    theme: "light",
    board: {
      items: {
        "7": { title: "Sketch", status: "Draft" },
        "8": { title: "Layout", status: "Draft" },
      },
    },
  };
  if (scenario === "removed") delete initial.board.items[key];

  // Observe entry and return without adding instrumentation to any handler.
  const passes: Pass[] = [];
  const steps: Step[] = [];
  const inspect: Inspect = (level, handler) => (message, state) => {
    if (level === "App") passes.push({ calls: [], effects: [] });
    const pass = passes.length - 1;
    const call: Call = { level, message, state, effects: [] };
    const index = passes[pass].calls.push(call) - 1;
    steps.push({ pass, direction: "capture", index });
    call.effects = handler(message, state);
    steps.push({ pass, direction: "bubble", index });
    return call.effects;
  };

  const store = createStorePlugin(initial);
  // Deterministic transport. The real HTTP plugin decides which reply to
  // dispatch, and the real store sends the paint message with both states.
  const http = createHttpPlugin({
    fetch: async () =>
      scenario === "fail"
        ? Response.json(
            { ok: false },
            { status: 503, statusText: "Unavailable" },
          )
        : Response.json({ ok: true }),
  });
  const host = document.createElement("div");
  const app = createApp<State>({
    app: application(inspect),
    plugins: { store, http, dom: new DomPlugin() },
    onStep(_, effects) {
      const pass = passes.length - 1;
      passes[pass].effects = effects;
      effects.forEach((_, index) =>
        steps.push({ pass, direction: "perform", index }),
      );
    },
  });
  try {
    app.perform(DomPlugin.mount(host, appView));
    if (scenario === "removed") {
      app.dispatch({
        id: "board.card." + key + ".saved",
        payload: { status: 200, data: { ok: true } },
      });
    } else {
      const index = Object.keys(initial.board.items).indexOf(key);
      const row = host.querySelectorAll("article")[index];
      row.querySelectorAll("button")[scenario === "rename" ? 1 : 0].click();
    }
    await http.settled();
    const rendered = Array.from(host.querySelectorAll("article"), (node) => ({
      title: node.querySelector("b")!.textContent,
      status: node.querySelector("span")!.textContent,
    }));
    return { steps, passes, rendered, initial, final: store.getState() };
  } finally {
    app.dispose();
  }
}
export type Trace = Awaited<ReturnType<typeof trace>>;
