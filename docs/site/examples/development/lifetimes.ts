import type { Dispatch, Message, Plugin } from "@pavlus/core";
import {
  HostEngine as Engine,
  lifetimeOf,
  scopeEffect,
} from "@pavlus/devtools";

function cards({ id, payload }: Message) {
  if (id === "open")
    return [
      scopeEffect(
        { plugin: "load", type: "read", id: payload },
        { name: "cards." + payload, select: (state) => state },
      ),
    ];
  if (id === "loaded")
    return [{ plugin: "log", type: "write", value: payload }];
  return [];
}

export type Action = "keep" | "close" | "reopen" | "remove" | "replace";

export function tryReplies(action: Action) {
  const pending: { scope: string; signal: AbortSignal; send: Dispatch }[] = [];
  const received = new Set<number>();
  function createLoader(): Plugin {
    const controller = new AbortController();
    return {
      handle(_, dispatch) {
        const card = lifetimeOf(dispatch)!;
        const signal = AbortSignal.any([controller.signal, card.signal]);
        pending.push({
          scope: card.scope,
          signal,
          send(message) {
            if (!signal.aborted) dispatch(message);
          },
        });
      },
      dispose() {
        controller.abort();
      },
    };
  }
  const engine = new Engine(cards, {
    log: {
      handle(effect) {
        received.add(effect.value as number);
      },
    },
  });
  const remove = engine.use("load", createLoader());
  const open = (card: number) => engine.dispatch({ id: "open", payload: card });
  open(7);
  open(8);

  if (action === "close" || action === "reopen") engine.releaseScope("cards.7");
  if (action === "remove" || action === "replace") remove();
  if (action === "replace") engine.use("load", createLoader());
  if (action === "reopen" || action === "replace") open(7);

  // Simulate a network that still delivers every reply, even after cancellation.
  return pending.map(({ scope, signal, send }, index) => {
    send({ id: "loaded", payload: index });
    return { scope, aborted: signal.aborted, delivered: received.has(index) };
  });
}
