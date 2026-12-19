/** Serializable summary of a DOM event, attached to messages by the DOM plugin. */
export interface DomEventInfo {
  type: string;
  value?: string;
  checked?: boolean;
  key?: string;
  /** Which pointer button went down (1: the middle one); set only when it is
      not the primary button, so the common press stays untouched. */
  button?: number;
  buttons?: number;
}

/** Input of the application: plain data. */
export interface Message {
  id: string;
  payload?: unknown;
  /** Plugin that produced a structured reply, e.g. "store" for state snapshots. */
  origin?: string;
  /**
   * Context that rides with the message (a server request id, the connection
   * it belongs to...). The core copies it onto every effect the message
   * produces and onto replies sent through the context of that effect.
   * An explicit context on an effect or reply takes precedence.
   */
  ctx?: Record<string, unknown>;
  event?: DomEventInfo;
}

/** Output of the application: a request for a plugin to do something. */
export interface Effect {
  /** Name of the plugin that handles this effect. */
  plugin: string;
  type: string;
  /** Stamped by the core from the message being handled (see Message.ctx). */
  ctx?: Record<string, unknown>;
  [key: string]: unknown;
}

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

export interface PluginContext<S = unknown> {
  /** Available only with tracing enabled. Never copied onto application data. */
  readonly trace?: { readonly origin?: EffectOrigin };
  /** Local resource lifetime. Shared plugins should partition resources by signal. */
  readonly signal?: AbortSignal;
  readonly scope?: string;
  readonly messageId?: string;
  readonly diagnose?: (event: Diagnostic) => void;
  /** Feed a message back into the application. Safe to call from anywhere. */
  dispatch(message: Message, input?: TraceInput): void;
  /** Current application state (from the store plugin). */
  getState(): S;
  /**
   * Applies an effect directly, without going through the application
   * (devtools, tests): the plugin runs, and plugins are notified if the
   * state changed.
   */
  dispatchEffect(effect: Effect): void;
}

/**
 * A plugin does the dirty work for one family of effects. Plugins own all
 * their mutable state (listeners, requests, timers, sockets...).
 */
/** What every effect has; plugin-specific effects add their own fields. */
export interface EffectLike {
  plugin: string;
  type: string;
}

export interface Plugin<E extends EffectLike = Effect, S = unknown> {
  readonly name: string;
  /** Local message fields to prefix when an effect leaves a child. */
  readonly replies?: readonly string[];
  init?(ctx: PluginContext<S>): void;
  handle(effect: E, ctx: PluginContext<S>): void;
  /** Called after the application state changed. */
  onState?(state: S, ctx: PluginContext<S>): void;
  dispose?(): void;
}

/** A plugin that owns application state. */
export interface StatefulPlugin<
  S = unknown,
  E extends EffectLike = Effect,
> extends Plugin<E, S> {
  getState(): S;
}

/** The whole application: pure, deterministic, no side effects. */
export type AppFn<S = any> = (message: Message, state: S) => Effect[];

/** Debug-only provenance. Neither application messages nor effects carry trace data. */
export interface EffectOrigin {
  seq: number;
  index: number;
  plugin: string;
}
export interface HandlerVisit {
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
  after?: () => void;
  visits: (HandlerVisit | { kind: "out"; path: string; effects: Effect[] })[];
}

/** Define a reusable plugin or a descriptor to spread into its implementation. */
export function definePlugin<
  const P extends Pick<Plugin, "name" | "replies"> & Partial<Plugin>,
>(plugin: P): P {
  return plugin;
}
