import type { App } from "./app.ts";
import { markHandled } from "./scope.ts";
import type { AppFn, Effect, Message } from "./types.ts";

/** Map local message names to payloads. Use void for a message with no payload. */
export type MessageOf<M> = {
  [K in keyof M & string]: Omit<Message, "id" | "payload"> & {
    id: K;
  } & (undefined extends M[K] ? { payload?: M[K] } : { payload: M[K] });
}[keyof M & string];

/** Check reply names on each variant of a plugin effect union. */
export type EffectOf<M, E extends Effect> = E extends Effect
  ? {
      [K in keyof E]: K extends "replyTo" | `on${string}`
        ? E[K] extends string | undefined
          ? keyof M & E[K]
          : E[K]
        : E[K];
    }
  : never;

export type Handlers<M, S, E extends Effect> = {
  [K in keyof M & string]: (
    message: Extract<MessageOf<M>, { id: K }>,
    state: S,
  ) => EffectOf<M, E>[];
};

declare const contract: unique symbol;
export type TypedHandler<M, S, E extends Effect> = AppFn<S> & {
  readonly [contract]: Handlers<M, S, E>;
};
export type TypedApp<M, E extends Effect> = Omit<
  App,
  "dispatch" | "perform"
> & {
  dispatch(message: MessageOf<M>): void;
  perform(effect: EffectOf<M, E>): void;
};

/** A complete, statically checked handler table. Plugins still send ordinary messages. */
export function defineHandlers<M, S, E extends Effect>(
  handlers: Handlers<M, S, E>,
): TypedHandler<M, S, E> {
  const run: AppFn<S> = (message, state) => {
    const handler = Object.hasOwn(handlers, message.id)
      ? handlers[message.id as keyof M & string]
      : undefined;
    markHandled(!!handler);
    return handler ? handler(message as never, state) : [];
  };
  return run as TypedHandler<M, S, E>;
}

/** Recover the local handler names and payloads from a defineHandlers function. */
export type HandlerTable<T> = T extends { readonly [contract]: infer H }
  ? H
  : T;
