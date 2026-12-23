import type { EngineHandle } from "./engine.ts";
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

export type Handlers<M, E extends Effect> = {
  [K in keyof M & string]: (
    message: Extract<MessageOf<M>, { id: K }>,
  ) => EffectOf<M, E>[];
};

declare const contract: unique symbol;
export type TypedHandler<M, E extends Effect> = AppFn & {
  readonly [contract]: Handlers<M, E>;
};
export type TypedEngineHandle<M, E extends Effect> = Omit<
  EngineHandle,
  "dispatch" | "perform"
> & {
  dispatch(message: MessageOf<M>): void;
  perform(effect: EffectOf<M, E>): void;
};

/** A complete, statically checked handler table. Plugins still send ordinary messages. */
export function defineHandlers<M, E extends Effect>(
  handlers: Handlers<M, E>,
): TypedHandler<M, E> {
  const run: AppFn = (message) => {
    const handler = Object.hasOwn(handlers, message.id)
      ? handlers[message.id as keyof M & string]
      : undefined;
    return handler ? handler(message as never) : [];
  };
  return run as TypedHandler<M, E>;
}

/** Recover the local handler names and payloads from a defineHandlers function. */
export type HandlerTable<T> = T extends { readonly [contract]: infer H }
  ? H
  : T;
