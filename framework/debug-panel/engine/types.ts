import type { Effect, Message } from "@pavlus/core";

/** Origin of a reply, excluding potentially large or sensitive request data. */
export interface ReplySource {
  plugin: string;
  type: string;
  scope: string;
  messageId?: string;
  id?: string;
}

export type Diagnostic =
  | { type: "unhandled-message"; messageId: string; source?: ReplySource }
  | {
      type: "resource-conflict";
      plugin: string;
      scope: string;
      id: string;
      previous?: string;
      messageId?: string;
    };

/** Serializable source of an external input. Registration is a separate
 * relationship from a reply to the effect that installed a listener. */
export interface TraceInput {
  type: string;
  label?: string;
  detail?: Record<string, string | number | boolean>;
  /** true uses the current effect. Use an explicit origin for delegated callbacks. */
  subscription?: true | EffectOrigin;
}

export interface EventOrigin extends Omit<TraceInput, "subscription"> {
  plugin: string;
  registeredBy?: EffectOrigin;
}

/** External input sources can include the event that caused a reply. */
export type InputDispatch = (message: Message, input?: TraceInput) => void;

/** Debug-only provenance. Neither application messages nor effects carry trace data. */
export interface EffectOrigin {
  seq: number;
  index: number;
  plugin: string;
}
export interface HandlerVisit {
  /** Local debug reference, never serialized into recordings. */
  readonly subject?: unknown;
  kind: "in";
  path: string;
  message: Message;
  state: unknown;
}

/** Optional instrumentation supplied by a development observer. The core
 * never constructs a proxy or knows how to inspect application state. */
export type ObserveHandler = (visit: HandlerVisit) => {
  state: unknown;
  finish(effects: Effect[]): Effect[];
};
export interface EffectObserver {
  afterEffect?: (index: number, before: unknown, after: unknown) => void;
}
export interface StepTrace extends EffectObserver {
  seq: number;
  cause?: EffectOrigin;
  event?: EventOrigin;
  scopes: string[];
  /** Observer hook after the last plugin returned, before the next queued message. */
  after?: (before: unknown, after: unknown) => void;
  visits: (HandlerVisit | { kind: "out"; path: string; effects: Effect[] })[];
}
