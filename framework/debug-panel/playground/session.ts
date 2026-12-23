import {
  toHandler,
  type ComponentLike,
  type Effect,
  type Message,
} from "@pavlus/client";
import {
  createStorePlugin,
  type StoreEffect,
} from "@pavlus/client/plugins/store";
import { generateTest } from "../application/generate.ts";
import {
  maskKeys,
  messageKey,
  type Recording,
  type Step,
} from "../application/recording.ts";

export type Capture = {
  seq: number;
  path: string;
  subject: ComponentLike<any>;
  json: string;
};
export type Input = { state: unknown; message: Message };
export type Turn = Input & {
  effects: Effect[];
  next: unknown;
  resolved?: Effect[];
};

export function parse(text: string) {
  return JSON.parse(text, (key, value) => {
    if (key === "__proto__" || key === "prototype" || key === "constructor")
      throw Error("Reserved object key");
    return value;
  });
}

// Never pass effects to the inspected application's plugins. Store writes
// use the real reducer on a private copy. Other replies are explicit inputs.
export function simulate(subject: Capture["subject"], input: Input) {
  const run = toHandler(subject);
  const local = createStorePlugin(structuredClone(input.state), {
    maxHistory: 0,
  });
  const queue = [structuredClone(input.message)];
  const turns: Turn[] = [];
  while (queue.length) {
    if (turns.length === 32)
      throw Error("Stopped after 32 local messages. Check store reply loops.");
    const message = queue.shift()!;
    if (typeof message?.id !== "string" || !message.id)
      throw Error("Enter a message with an id.");
    const state = local.getState();
    const effects = run(message, structuredClone(state));
    for (const effect of effects) {
      if (effect.plugin !== "store") continue;
      if (
        String(effect.path)
          .split(/[.,]/)
          .some((k) => ["__proto__", "constructor", "prototype"].includes(k))
      )
        throw Error("Reserved store path");
      local.handle(effect as StoreEffect, (message) => queue.push(message));
    }
    turns.push({ state, message, effects, next: local.getState() });
  }
  return turns;
}

export function exportTurn(
  c: Capture,
  turn: Turn,
  module: string,
  symbol: string,
  kind: "class" | "handler",
) {
  const { path } = c;
  const { message, state } = turn;
  const effects = JSON.parse(
    JSON.stringify(turn.effects, (_, v) =>
      typeof v === "function" ? "ƒ recipe()" : v,
    ),
  );
  const step: Step = {
    type: "step",
    seq: 1,
    time: 0,
    appId: "fixture",
    message: path ? { id: path + "." + message.id } : message,
    effects: [],
    visits: [
      { kind: "in", path, state, message },
      { kind: "out", path, effects },
    ],
  };
  const recording: Recording = {
    info: {
      id: "fixture",
      name: "fixture",
      plugins: [],
      hasStore: false,
      components: [],
    },
    steps: [step],
    history: [],
    future: [],
    io: {},
    dropped: 0,
  };
  return generateTest(
    recording,
    {
      path,
      message: message.id,
      module,
      symbol,
      kind,
      anchor: messageKey(step),
    },
    maskKeys,
  );
}
