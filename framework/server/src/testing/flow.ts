import type { AppFn } from "@pavlus/devtools/host";
// `flow` runs a handler without any plugin: send a message, get the effects
// (stamped with the message's ctx, as the runtime would), and the state moves
// as the `requests` plugin would move it.
import type { Effect, Message } from "@pavlus/core";
import { withContext } from "../ctx.ts";
import {
  applyRequestsEffect,
  type ServerState,
} from "../plugins/requests/mod.ts";
import {
  dispatchRoute,
  type Router,
  type RouteTable,
  toRouter,
} from "../routing.ts";

export interface FlowOptions<S extends ServerState> {
  state?: Partial<S>;
  routes?: RouteTable | Router;
}

export interface Flow<S extends ServerState> {
  /** Handles one message: returns the effects, applies state effects. */
  send(message: Message): Effect[];
  readonly state: S;
  /** Every `[message, effects]` so far. */
  readonly log: readonly (readonly [Message, Effect[]])[];
}

export function flow<S extends ServerState = ServerState>(
  handler: AppFn<S>,
  opts: FlowOptions<S> = {},
): Flow<S> {
  const router = opts.routes ? toRouter(opts.routes) : undefined;
  let state = {
    ...opts.state,
    requests: { ...opts.state?.requests }, // the map is updated in place
    shared: opts.state?.shared ?? {},
  } as S;
  const log: (readonly [Message, Effect[]])[] = [];
  return {
    get state() {
      return state;
    },
    log,
    send(message) {
      let msg = message;
      const rid = msg.ctx?.rid;
      if (typeof rid === "string" && !(rid in state.requests))
        state.requests[rid] = {};
      let produced: Effect[];
      const routed =
        router && msg.id === "http.request"
          ? dispatchRoute(router, msg)
          : undefined;
      if (routed && "effects" in routed) produced = routed.effects;
      else {
        if (routed) msg = routed.message;
        produced = handler(msg, state);
      }
      const effects = msg.ctx
        ? produced.map((e) => withContext(msg, e))
        : produced;
      for (const e of effects) state = applyRequestsEffect(state, e);
      log.push([message, effects]);
      return effects;
    },
  };
}
