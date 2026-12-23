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
  /** Optional metadata. Passed through unchanged when plugins supply data. */
  ctx?: Record<string, unknown>;
  event?: DomEventInfo;
  /** Current values supplied by plugins, keyed by registration name. */
  injected?: Readonly<Record<string, unknown>>;
}

/** Output of the application: a request for a plugin to do something. */
export interface Effect {
  /** Registration key of the plugin that handles this effect. */
  plugin: string;
  type: string;
  /** Optional metadata supplied by the caller or runtime. */
  ctx?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Queue a message for the application. */
export type Dispatch = (message: Message) => void;

/** What every effect has; plugin-specific effects add their own fields. */
export interface EffectLike {
  plugin: string;
  type: string;
}

export interface Plugin<E extends EffectLike = Effect> {
  /** Local message fields to prefix when an effect leaves a child. */
  readonly replies?: readonly string[];
  /** Read synchronously before the application handles a message. */
  injectMessage?(message: Readonly<Message>): unknown;
  init?(dispatch: Dispatch): void;
  handle(effect: E, dispatch: Dispatch): void;
  /** Cancel work owned by this plugin on removal or failed startup. */
  dispose?(): void;
}

/** The application chooses the address of each plugin, e.g. { store, dom }. */
export type PluginMap = Readonly<Record<string, Plugin<any>>>;

/** All input comes from the message, including data supplied by plugins. */
export type AppFn = (message: Message) => Effect[];

/** Define a reusable plugin or a descriptor to spread into its implementation. */
export function definePlugin<const P extends Partial<Plugin>>(plugin: P): P {
  return plugin;
}
