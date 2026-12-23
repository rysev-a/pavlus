import type { Effect, MessageOf, EffectOf } from "@pavlus/core";
import { markHandled } from "./scope.ts";
import type { AppFn } from "./host.ts";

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
