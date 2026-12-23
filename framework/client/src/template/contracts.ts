import type { DomEventInfo, Message } from "@pavlus/core";

/** Values accepted by a typed text interpolation. */
export type TextValue = string | number | boolean | null | undefined;

/** The DOM plugin supplies an event snapshot alongside the original payload. */
export type DomMessage<Name extends string, Payload = undefined> = Omit<
  Message,
  "event" | "payload"
> & {
  event: DomEventInfo & { type: Name };
} & (undefined extends Payload ? { payload?: Payload } : { payload: Payload });

export type Click<T = undefined> = DomMessage<"click", T>;
export type Input<T = undefined> = DomMessage<"input", T>;
export type Change<T = undefined> = DomMessage<"change", T>;
