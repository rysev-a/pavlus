/**
 * The in-page half of the Pavlus debug panel (`debug-panel/extension`).
 *
 * Wiring an app in (see debug-panel/README.md):
 *
 * ```ts
 * import { withDevTools } from "framework/debug-panel/agent/pavlus-debug-agent.ts";
 *
 * const start = withDevTools(createApp, { name: "admin", enabled: import.meta.env.DEV });
 * const app = start({ app: shell, plugins: { store, dom: new DomPlugin() } });
 * ```
 *
 * What the agent records, and how it reaches Chrome DevTools:
 *
 * - every message (`onStep`) with its effects; each effect carries how long
 *   the plugin took (`dur`, measured by wrapping the plugin's `handle`) and,
 *   for HTTP, how long the round trip to the answer message was (`wait`);
 * - the store state after every change, plus the store's own history as a
 *   timeline (which message caused which `set` / `merge` / `remove`);
 * - everything is streamed to the page as
 *   `{ source: "__pavlus_agent__", … }` via `postMessage`, where the
 *   extension's content script picks it up.
 *
 * A `step` is posted only after its last effect has been handled, so the
 * durations are already in the record when it crosses `postMessage` (the
 * browser clones the payload at that point — later mutations would be lost).
 * Commands from the panel (`{ source: "__pavlus_panel__", cmd: … }`) drive
 * the time travel: `undo` / `redo` / `restoreTo` are applied with
 * `app.perform`, so the change goes through the real core and every
 * plugin (DOM!) hears about it, exactly like an app-produced effect.
 * Commands other than `hello` carry an `appId` and are ignored by agents
 * with a different id, so several apps can share one page.
 *
 * The environment is abstracted behind `DebugHost` (the browser `window` in
 * production, a fake in tests).
 */

import type {
  ChildSpec,
  createApp,
  CreateAppOptions,
  ComponentLike,
  Effect,
  Message,
  Plugin,
  PluginMap,
  Dispatch,
  Routing,
  StepTrace,
  EffectOrigin,
  EffectObserver,
  ObserveHandler,
  EventOrigin,
} from "@pavlus/client";
import { httpObserver } from "./http.ts";
import { routeName } from "@pavlus/client";
import {
  changes,
  createStateTracker,
  type Change,
  type Observations,
  type StateReads,
} from "./state.ts";
import type {
  HistoryEntry,
  StoreChange,
  StorePlugin,
  UpdateEffect,
} from "@pavlus/client/plugins/store";

/** Everything the agent needs from its environment (fake-able in tests). */
export interface DebugHost {
  addEventListener(type: "message", fn: (ev: { data?: unknown }) => void): void;
  /** `"*"` is passed as `targetOrigin`: jsdom demands the second argument. */
  postMessage(data: unknown, targetOrigin?: string): void;
  removeEventListener?(
    type: "message",
    fn: (ev: { data?: unknown }) => void,
  ): void;
  setTimeout(fn: () => void, ms: number): unknown;
  performance?: { now(): number };
}

export interface DebugAppInfo {
  id: string;
  name: string;
  /** Plugin names, in registration order. */
  plugins: string[];
  serverPlugins?: string[];
  hasStore: boolean;
  fullstack?: boolean;
  /** Development only. Panel undo/redo starts a new history of observed writes. */
  stateEpoch?: number;
  /**
   * The app's components as dotted paths (`"users"`, `"users.editor"`),
   * walked from the `app` option's `children` / `routing`. Empty when the
   * agent was created without `app`.
   */
  components: string[];
  /** Display tag per component path (`ChildSpec.tag` / the component's `tag`). */
  tags?: Record<string, string>;
  /**
   * State key path per component path (`"users.list"` for a component whose
   * chain has `key: "users"` then `key: "list"`): where the component's
   * slice lives in the app state. Absent entry (or absent map) = the whole
   * state — a `select` child or a keyless chain sees the parent's slice.
   */
  compKeys?: Record<string, string>;
  /**
   * Paths that are `each` groups — a keyed embed's instance name, not a
   * component of its own (no messages, no state slice). The panel renders
   * them as a node of their own (named by the tag, `user-row`) holding the
   * instances, labeled `componentName.<key>` (`user-row.7`).
   */
  eachGroups?: string[];
  /**
   * Cycles — a component that embeds itself, directly or through its
   * children: repeat path → the path of its first occurrence on the chain
   * (the cycle's root). The walk shows one repeat deep; a third occurrence
   * is a leaf marker, not walked further.
   */
  cycles?: Record<string, string>;
}

/** One observed input or output line of a component. */
export interface DebugIOEntry {
  /** Input: the full message id. Output: `"plugin:type"`. */
  id: string;
  /** How many times it was seen. */
  n: number;
  /** When it was last seen (Date.now()). */
  at: number;
  /** Output only: one-line summary of the last effect. */
  summary?: string;
}

/** Observed input/output of a component at a dotted path. */
export interface DebugIO {
  input: DebugIOEntry[];
  output: DebugIOEntry[];
}

export interface DebugEffectRec {
  uid: string;
  changes?: Observations<Change>;
  scope?: string;
  time: number;
  plugin: string;
  type: string;
  /** One-line summary for the list view. */
  summary: string;
  /** The effect itself, minus `plugin` / `type`. */
  detail: Record<string, unknown>;
  /** How long the plugin took, synchronously (ms). */
  dur?: number;
  /** HTTP only: request → answer message (ms). */
  wait?: number;
}

export interface DebugTimelineEntry {
  seq?: number;
  time: number;
  type: string;
  path: string;
  /**
   * The change's value, cloned for the panel (a marker instead when too big
   * or unserializable; absent for `remove` and for old agents).
   */
  value?: unknown;
  /** The message that caused the change; `null` if the panel applied it. */
  msgId: string | null;
}

export interface DebugMessageInfo {
  id: string;
  ctx?: unknown;
  origin?: string;
  payload?: unknown;
  event?: unknown;
}

export type DebugInput = Omit<EventOrigin, "registeredBy"> & {
  registeredBy?: string;
};
export type Inspection = {
  label: string;
  createdBy?: string;
  updatedBy?: string;
  listeners: { type: string; message: string; registeredBy?: string }[];
};

export type Visit =
  | {
      kind: "in";
      path: string;
      message: DebugMessageInfo;
      state?: unknown;
      reads?: StateReads;
    }
  | { kind: "out"; path: string; effects: Effect[] };
export type AgentEvent =
  | {
      type: "step";
      playground?: string[];
      appId: string;
      seq: number;
      time: number;
      message: DebugMessageInfo;
      /** Exact dispatching effect, independent of user-defined request IDs. */
      cause?: string;
      /** Additional dependencies when asynchronous work joins. */
      causes?: string[];
      /** Optional origin label for a shared full-stack recording. */
      runtime?: string;
      serverPlugins?: string[];
      note?: string;
      input?: DebugInput;
      direct?: boolean;
      stateEpoch?: number;
      visits?: Visit[];
      /** The plugin that dispatched the message; absent = the page. */
      from?: string;
      effects: DebugEffectRec[];
      /** Component paths that received the message (deepest last). */
      comps?: string[];
    }
  | {
      type: "state";
      stateEpoch?: number;
      seq?: number;
      appId: string;
      time: number;
      state: unknown;
      /** True if the state was too big to send. */
      truncated?: boolean;
      /**
       * The live component list, present only when it changed with this
       * state: `each` children gain and lose instances as their map changes.
       * Riding the state event keeps the hello replay ordered — a fresh
       * hello list is never overwritten by an older replayed one.
       */
      components?: string[];
      /** Display tags, full map, present with `components`. */
      tags?: Record<string, string>;
      /** State key paths, full map, present with `components`. */
      compKeys?: Record<string, string>;
      /** `each` group paths, full list, present with `components`. */
      eachGroups?: string[];
      /** Repeat path → cycle root path, present with `components`. */
      cycles?: Record<string, string>;
    }
  | {
      type: "history+";
      appId: string;
      length?: number;
      redo?: number;
      entries: DebugTimelineEntry[];
    }
  | { type: "history-"; appId: string; length: number; redo?: number }
  | { type: "wait"; appId: string; uid: string; ms: number };

export interface HelloMsg {
  source: typeof SOURCE_AGENT;
  type: "hello";
  v: typeof AGENT_VERSION;
  apps: DebugAppInfo[];
  /** Latest state per app id (omitted when too big). */
  state: Record<string, unknown>;
  /** Full store history per app id. */
  history: Record<string, DebugTimelineEntry[]>;
  /** How many changes can be redone, per app id. */
  redo: Record<string, number>;
  /** Everything the agent recorded so far (capped). */
  replay: AgentEvent[];
  /** How many replay events were dropped by the cap. */
  dropped: number;
  /** Observed per-component input/output, by dotted path. */
  io?: Record<string, DebugIO>;
}

export interface BatchMsg {
  source: typeof SOURCE_AGENT;
  batch: AgentEvent[];
  inspection?: { appId: string; result: Inspection | null };
}

const SOURCE_AGENT = "__pavlus_agent__";
const SOURCE_PANEL = "__pavlus_panel__";
/** Ring buffer of everything recorded, replayed to a late-connecting panel. */
const MAX_EVENTS = 3000;
/** How many replay events a hello carries (the oldest are dropped). */
const MAX_REPLAY = 1500;
/** States bigger than this are not shipped, only their size. */
const MAX_STATE_CHARS = 300_000;
/** Change values bigger than this are not shipped, only a marker. */
const MAX_VALUE_CHARS = 50_000;
/** Default event-batching window; `opts.flushMs` overrides. */
const FLUSH_MS = 60;

const AGENT_VERSION = "pavlus-debug 2.0.0";

/** `createPavlusDebug({ name, app })` — one agent per `createApp`. */
export interface PavlusDebug {
  traceFetch?: ReturnType<typeof httpObserver>["fetchTrace"];
  /** Add to the app's plugin object as debug. */
  plugin: Plugin;
  /** Pass as `createApp`'s `onStep`. */
  onStep: ((message: Message, effects: Effect[], trace?: StepTrace) => void) & {
    trace: true;
    observeHandler?: ObserveHandler;
    direct: (
      effect: Effect,
      observer?: EffectObserver,
    ) => EffectOrigin | undefined;
  };
  /**
   * Call before `createApp` with the same plugin object: wraps every plugin's
   * `handle` to measure how long each effect took, and finds the store.
   */
  watch(plugins: PluginMap): void;
  /** Create a timed adapter while leaving the supplied plugin intact. */
  decorate(name: string, plugin: Plugin<any>): Plugin<any>;
  /** For poking from the console. */
  agent: { id: string; recorded(): number };
}

const usedNames = new Map<string, number>();

/** Per-component io maps stop growing at this many paths. */
const MAX_IO_PATHS = 300;
/** io lists shipped in a hello are capped per direction. */
const MAX_IO_LIST = 50;
/**
 * Live instances reported per `each` child: a keyed embed is one component
 * per element of a state map, but a tree of more than this is unreadable
 * anyway (the state itself is never truncated by this).
 */
const MAX_INSTANCES = 100;
/**
 * How many times the same component may appear on one chain: the original
 * plus one repeat, so a cycle (`node` embedding `node`) shows its structure
 * one level deep and then stops — the marker leaf says "and so on".
 */
const MAX_CYCLES = 2;
function isDevelopment() {
  return (
    (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV ??
    (typeof process !== "undefined" && process.env.NODE_ENV === "development")
  );
}

interface DebugOptions {
  name?: string;
  /** Application message to request once after a successful time travel edit. */
  onRestore?: string;
  /** Disable state tracking for handlers that compare external object identities. */
  trackState?: boolean;
  /** Time before crossing postMessage. Zero streams changes immediately. */
  flushMs?: number;
}

export function createPavlusDebug(
  opts: DebugOptions & { app?: ComponentLike<any> } = {},
  host: DebugHost = globalThis as unknown as DebugHost,
): PavlusDebug {
  const dev = isDevelopment();
  const tracker =
    dev && opts.trackState !== false ? createStateTracker() : undefined;
  const http = dev ? httpObserver() : undefined;
  const base = opts.name ?? "app";
  const n = usedNames.get(base) ?? 0;
  usedNames.set(base, n + 1);
  const appId = n === 0 ? base : `${base}#${n}`;
  const name = base;

  const wall = (): number => Date.now();
  const mono = (): number => (host.performance ? host.performance.now() : 0);
  const ms = (v: number): number => Math.round(v * 10) / 10;
  const flushMs = Math.max(0, opts.flushMs ?? FLUSH_MS);

  let perform: ((effect: Effect) => void) | undefined;
  let store: StorePlugin<any> | undefined;
  const pluginNames: string[] = [];
  let lastHistLen = 0;
  // A later hello must keep each change's actual cause, even with repeated IDs.
  const entriesByChange = new WeakMap<HistoryEntry, DebugTimelineEntry>();
  let lastMsgId: string | null = null;
  let handlingStep = false;
  /** Last component list shipped (state events carry it only when it changed). */
  let lastComps = "";
  let seq = 0;
  /** True while the agent itself applies an effect (undo/redo/restoreTo). */
  let applyingControl = false;
  const timings = new WeakMap<Effect, DebugEffectRec>();
  const redoStack: (StoreChange | UpdateEffect)[] = [];
  /** Observed component inputs: path → (message id → count/last time). */
  const ioIn = new Map<string, Map<string, { n: number; at: number }>>();
  /** Observed component outputs: path → ("plugin:type" → count/summary). */
  const ioOut = new Map<
    string,
    Map<string, { n: number; at: number; summary: string }>
  >();

  const events: AgentEvent[] = [];
  let sent = 0;
  let flushScheduled = false;
  let disposed = false;
  const cleanup: (() => void)[] = [];
  const captures = new Map<
    number,
    import("../playground/session.ts").Capture[]
  >();
  let captureChars = 0;
  let closePlayground: (() => void) | undefined;
  cleanup.push(() => {
    captures.clear();
    closePlayground?.();
  });

  const push = (e: AgentEvent): void => {
    events.push(e);
    if (events.length > MAX_EVENTS) {
      events.shift();
      if (sent > 0) sent--;
    }
    if (!flushScheduled) {
      flushScheduled = true;
      host.setTimeout(() => {
        flushScheduled = false;
        flush();
      }, flushMs);
    }
  };

  const flush = (): void => {
    if (disposed || sent >= events.length) return;
    const batch = events.slice(sent);
    sent = events.length;
    const msg: BatchMsg = { source: SOURCE_AGENT, batch };
    host.postMessage(msg, "*");
  };

  const shortJson = (v: unknown): string => {
    try {
      const s = JSON.stringify(v) ?? "undefined";
      return s.length > 60 ? `${s.slice(0, 59)}…` : s;
    } catch {
      return "(unserializable)";
    }
  };

  /**
   * Everything posted to the panel crosses `postMessage`, whose structured
   * clone throws on functions ("Function object could not be cloned"), DOM
   * nodes, symbols and promises — e.g. a `dom:mount` effect carries `view`,
   * a compiled template function. Deep-copies plain objects and arrays,
   * replacing non-cloneable values with markers. Bigints and cycles also need markers
   * because the Chrome extension port serializes messages as JSON.
   */
  const cloneSafe = (
    v: unknown,
    depth = 0,
    seen = new Map<unknown, unknown>(),
  ): unknown => {
    if (v === null || typeof v !== "object") {
      if (typeof v === "function") return v.name ? `ƒ ${v.name}()` : "ƒ ()";
      if (typeof v === "bigint" || typeof v === "symbol") return String(v);
      return v;
    }
    if (typeof Node !== "undefined" && v instanceof Node)
      return `<${v.nodeName.toLowerCase()}>`;
    if (v instanceof Promise) return "Promise";
    if (v instanceof Date) return v;
    if (
      v instanceof RegExp ||
      v instanceof Map ||
      v instanceof Set ||
      v instanceof Error ||
      v instanceof ArrayBuffer ||
      ArrayBuffer.isView(v)
    )
      return Object.prototype.toString.call(v);
    const cached = seen.get(v);
    if (cached !== undefined) return "(circular)";
    if (depth >= 12) return "(depth limit)";
    const out: Record<string, unknown> = Array.isArray(v)
      ? ([] as unknown as Record<string, unknown>)
      : {};
    seen.set(v, out);
    let entries: [string, unknown][];
    try {
      entries = Object.entries(v);
    } catch {
      return "(uninspectable)";
    }
    for (const [k, val] of entries) {
      try {
        if (k !== "__proto__") out[k] = cloneSafe(val, depth + 1, seen);
      } catch {
        out[k] = "(uninspectable)";
      }
    }
    seen.delete(v);
    return out;
  };

  const summarize = (rest: Record<string, unknown>, key: string): string => {
    switch (key) {
      case "http:request":
        return `${String(rest.method ?? "GET")} ${String(rest.url ?? "")}`;
      case "http:cancel":
        return String(rest.id ?? "");
      case "store:set":
      case "store:merge":
        return `${String(rest.path ?? "")} = ${shortJson(rest.value)}`;
      case "store:remove":
        return String(rest.path ?? "");
      case "store:undo":
        return rest.steps === undefined ? "" : String(rest.steps);
      case "store:restoreTo":
        return String(rest.timestamp ?? "");
      case "dom:mount":
      case "dom:unmount":
        return String(rest.target ?? "");
      case "dom:focus":
      case "dom:blur":
        return String(rest.selector ?? "");
      default:
        return shortJson(rest);
    }
  };

  const effectRec = (uid: string, time: number, e: Effect): DebugEffectRec => {
    const { plugin, type, ...rest } = e;
    return {
      uid,
      time,
      plugin,
      type,
      summary: summarize(rest as Record<string, unknown>, `${plugin}:${type}`),
      detail: cloneSafe(rest) as Record<string, unknown>,
    };
  };

  /** A change value for the panel: cloned, or a marker when too big. */
  const valueOf = (v: unknown): unknown => {
    if (v === undefined) return undefined;
    try {
      return (JSON.stringify(v) ?? "").length <= MAX_VALUE_CHARS
        ? cloneSafe(v)
        : { "(value)": "too big to display" };
    } catch {
      return { "(value)": "unserializable" };
    }
  };

  const entryOf = (h: HistoryEntry): DebugTimelineEntry => {
    const found = entriesByChange.get(h);
    if (found) return found;
    const path = "path" in h.effect ? h.effect.path : h.restoreEffect.path;
    const entry: DebugTimelineEntry = {
      ...(applyingControl || lastMsgId === null ? {} : { seq }),
      time: h.timestamp,
      type: h.effect.type,
      // A recipe-style change (`update`) has no path of its own; the branch it
      // touched is the one its restore effect would set back.
      path: Array.isArray(path) ? path.join(".") : String(path ?? ""),
      value: valueOf("value" in h.effect ? h.effect.value : undefined),
      msgId: applyingControl ? null : lastMsgId,
    };
    entriesByChange.set(h, entry);
    return entry;
  };

  const uidOf = (origin?: EffectOrigin) =>
    origin && `${appId}:${origin.seq}:${origin.index}`;
  // Direct plugin work (such as the initial view mount) has no application
  // message. Use a separate range so normal message numbers never change.
  let directSeq = 0;
  function direct(
    effect: Effect,
    observer?: EffectObserver,
  ): EffectOrigin | undefined {
    if (disposed || handlingStep) return;
    if (applyingControl) {
      // Time travel has no graph node, but still changes the inspected state.
      if (observer)
        observer.afterEffect = (_, before, after) =>
          recordChange(before, after);
      return;
    }
    const origin = { seq: --directSeq, index: 0, plugin: effect.plugin };
    const time = wall();
    lastMsgId = null;
    const step: AgentEvent = {
      type: "step",
      appId,
      seq: origin.seq,
      time,
      direct: true,
      message: { id: "app.perform" },
      effects: [effectRec(uidOf(origin)!, time, effect)],
    };
    if (tracker) step.stateEpoch = tracker.epoch;
    if (observer) {
      observer.afterEffect = (_, before, after) => {
        if (tracker) step.effects[0].changes = changes(before, after);
        push(step);
        recordChange(before, after);
      };
    } else push(step);
    return origin;
  }

  const onStep = (
    message: Message,
    effects: Effect[],
    trace?: StepTrace,
  ): void => {
    seq = trace?.seq ?? seq + 1;
    const time = wall();
    const visits: Visit[] = [];
    const calls: import("../playground/session.ts").Capture[] = [];
    let batchChars = 0;
    const received = new Set<string>();
    const messageInfo = (m: Message): DebugMessageInfo => ({
      id: m.id,
      ...(m.ctx && { ctx: valueOf(m.ctx) }),
      ...(m.origin && { origin: m.origin }),
      ...(m.payload !== undefined && { payload: valueOf(m.payload) }),
      ...(m.event && { event: cloneSafe(m.event) }),
    });
    // Retain order, local arguments and the output *before* each parent transformation.
    for (const visit of trace?.visits ?? []) {
      const { path } = visit;
      if (visit.kind === "in") {
        received.add(path);
        const info = messageInfo(visit.message);
        visits.push({
          kind: "in",
          path,
          message: info,
          state: valueOf(visit.state),
          ...(tracker && { reads: tracker.reads.get(visit) }),
        });
        const subject = path ? visit.subject : opts.app;
        if (dev && subject && calls.length < 100 && batchChars < 1_000_000) {
          try {
            // State can be a read-tracking proxy. Keep only detached JSON locally.
            const json = JSON.stringify({
              state: visit.state,
              message: visit.message,
            });
            if (json.length <= 500_000) {
              calls.push({
                seq,
                path,
                subject: subject as ComponentLike<any>,
                json,
              });
              batchChars += json.length;
            }
          } catch {
            /* Non-serializable input is unavailable for replay. */
          }
        }
        if (ioIn.size >= MAX_IO_PATHS && !ioIn.has(path)) continue;
        let inputs = ioIn.get(path);
        if (!inputs) ioIn.set(path, (inputs = new Map()));
        const id = path ? path + "." + info.id : info.id;
        inputs.set(id, { at: time, n: (inputs.get(id)?.n ?? 0) + 1 });
      } else {
        const local = visit.effects.slice(0, 100);
        visits.push({
          kind: "out",
          path,
          effects: local.map((e) => ({
            plugin: e.plugin,
            type: e.type,
            ...(valueOf(e) as object),
          })),
        });
        if (ioOut.size >= MAX_IO_PATHS && !ioOut.has(path)) continue;
        let outputs = ioOut.get(path);
        if (!outputs) ioOut.set(path, (outputs = new Map()));
        for (const { plugin, type, ...rest } of local) {
          const key = plugin + ":" + type;
          outputs.set(key, {
            at: time,
            n: (outputs.get(key)?.n ?? 0) + 1,
            summary: shortJson(rest),
          });
        }
      }
    }
    if (!received.size) received.add("");
    const origin = trace?.cause;
    const cause = uidOf(origin);
    const input = trace?.event;
    const recs = effects.map((e, i) => {
      const rec = effectRec(`${appId}:${seq}:${i}`, time, e);
      rec.scope = trace?.scopes[i] ?? "";
      timings.set(e, rec);
      return rec;
    });
    lastMsgId = message.id;
    handlingStep = !!trace;
    if (calls.length) {
      captures.set(seq, calls);
      captureChars += batchChars;
      while (captures.size > 100 || captureChars > 4_000_000) {
        const [key, expired] = captures.entries().next().value!;
        for (const call of expired) captureChars -= call.json.length;
        captures.delete(key);
      }
    }
    const step: AgentEvent = {
      type: "step",
      ...(calls.length && { playground: calls.map((c) => c.path) }),
      appId,
      seq,
      time,
      message: messageInfo(message),
      from: input?.plugin ?? origin?.plugin,
      ...(input && {
        input: {
          ...input,
          detail: input.detail && { ...input.detail },
          registeredBy: uidOf(input.registeredBy),
        },
      }),
      cause,
      effects: recs,
      visits,
      comps: [...received],
    };
    const finish = () => {
      handlingStep = false;
      if (origin?.plugin === "http" && cause) {
        const backend = http?.consume(
          origin,
          appId,
          cause,
          () => --directSeq,
          time,
        );
        if (backend) {
          for (const event of backend.steps) push(event);
          step.cause = backend.cause;
          if (backend.truncated)
            step.note = "Server trace exceeded the header limit";
        }
      }
      push(step);
      // Explicit replies from any plugin can report latency. Keep support
      // for earlier HTTP adapters which dispatched just the message.
      if (origin && cause && (input || origin.plugin === "http")) {
        const prior = events.findLast(
          (e) => e.type === "step" && e.seq === origin.seq,
        );
        if (prior?.type === "step")
          push({ type: "wait", appId, uid: cause, ms: ms(time - prior.time) });
      }
    };
    if (trace && tracker) {
      step.stateEpoch = tracker.epoch;
      trace.afterEffect = (index, before, after) => {
        recs[index].changes = changes(before, after);
      };
    }
    if (trace) {
      trace.after = (before, after) => {
        finish();
        recordChange(before, after);
      };
    } else finish();
  };

  // Only the development trace sees snapshots. Record one per completed
  // message (including partial writes before an error) or direct host effect.
  function recordChange(before: unknown, state: unknown) {
    if (disposed || before === state) return;
    if (store) {
      const hist = store.history;
      if (!applyingControl) redoStack.length = 0;
      if (
        hist.length > lastHistLen ||
        (hist.length &&
          hist.length === lastHistLen &&
          !entriesByChange.has(hist.at(-1)!))
      ) {
        const entries: DebugTimelineEntry[] = [];
        let start = hist.length;
        while (start > 0 && !entriesByChange.has(hist[start - 1]!)) start--;
        for (let i = start; i < hist.length; i++)
          entries.push(entryOf(hist[i]!));
        push({
          type: "history+",
          appId,
          entries,
          length: hist.length,
          redo: redoStack.length,
        });
      } else if (hist.length < lastHistLen) {
        push({
          type: "history-",
          appId,
          length: hist.length,
          redo: redoStack.length,
        });
      }
      lastHistLen = hist.length;
    }
    let snap: unknown;
    let truncated = false;
    try {
      if ((JSON.stringify(state) ?? "").length <= MAX_STATE_CHARS)
        snap = cloneSafe(state);
      else truncated = true;
    } catch {
      truncated = true;
    }
    const ev: AgentEvent = {
      type: "state",
      seq: applyingControl || lastMsgId === null ? undefined : seq,
      appId,
      time: wall(),
      state: snap,
      truncated,
    };
    if (tracker) {
      // These controls intentionally bypass direct() and have no graph node.
      if (applyingControl) tracker.epoch++;
      ev.stateEpoch = tracker.epoch;
    }
    // the live instances of `each` children come and go with the state —
    // ship the component list when it changed, so the panel's tree follows
    const comps = componentsOf(state);
    const sig = JSON.stringify(comps);
    if (sig !== lastComps) {
      lastComps = sig;
      ev.components = comps.components;
      ev.tags = comps.tags;
      ev.compKeys = comps.compKeys;
      ev.eachGroups = comps.eachGroups;
      ev.cycles = comps.cycles;
    }
    push(ev);
  }

  const control = (effect: Effect): void => {
    if (!perform) return;
    applyingControl = true;
    try {
      perform(
        opts.onRestore === undefined
          ? effect
          : { ...effect, onSuccess: opts.onRestore },
      );
    } finally {
      applyingControl = false;
    }
  };

  /**
   * The app's components as dotted paths, walked again on every call — the
   * live instances of `each` children (a keyed embed is one component per
   * element of a state map) come and go with the state. An instance's path
   * (`list.row.7`) is the very path the component trace reports, so the
   * panel's tree and its message / io filters all line up; its state key
   * path is the element itself (`list.byId.7`). Returns the display tags and
   * the state key paths alongside.
   */
  const componentsOf = (
    state: unknown = store?.getState(),
  ): {
    components: string[];
    tags: Record<string, string>;
    compKeys: Record<string, string>;
    eachGroups: string[];
    cycles: Record<string, string>;
  } => {
    const out: string[] = [];
    const tagMap: Record<string, string> = {};
    const keyMap: Record<string, string> = {};
    const groupList: string[] = [];
    const cycleMap: Record<string, string> = {};
    const at = (path: string): unknown => {
      let o: unknown = state;
      for (const k of path.split(".")) {
        if (o == null || typeof o !== "object") return undefined;
        o = (o as Record<string, unknown>)[k];
      }
      return o;
    };
    const walk = (
      comp: unknown,
      prefix: string,
      keys: string,
      seen: Map<object, number>,
      firstPath: Map<object, string>,
    ): void => {
      if (!comp || typeof comp !== "object") return;
      // a component may appear on a chain twice (the original + one repeat,
      // so a cycle is visible); the third is a marker leaf, not walked
      const n = seen.get(comp) ?? 0;
      if (n >= MAX_CYCLES) return;
      // the guards are ancestors-only: the same component under two paths (an
      // `each` child's instances, a shared editor) is legitimately walked
      // once per path, only a cycle must stop the recursion
      const anc = new Map(seen);
      anc.set(comp, n + 1);
      const ancPaths = new Map(firstPath);
      if (n === 0) ancPaths.set(comp, prefix);
      const c = comp as {
        children?: Record<string, ChildSpec>;
        routing?: Routing;
      };
      // the child sees `state[key]` (`select` children without a key see the
      // same state as their parent), so its slice path is the chain's keys
      const childKeys = (spec: ChildSpec): string =>
        typeof spec.key === "string" && spec.key
          ? keys
            ? `${keys}.${spec.key}`
            : spec.key
          : keys;
      for (const [name, spec] of Object.entries(c.children ?? {})) {
        const path = prefix ? `${prefix}.${name}` : name;
        out.push(path);
        const each =
          typeof spec.each === "string" && spec.each ? spec.each : undefined;
        if (each) {
          // the group node keeps the embed's name; the instances nest under
          // it, one per element of the parent slice's map — narrowed to the
          // rendered keys when the app declares `live` (a page window), in
          // the app's own order (a key with a dot in it would nest deeper —
          // cosmetic, and rare)
          groupList.push(path);
          const slice = at(keys);
          const map =
            slice != null && typeof slice === "object"
              ? (slice as Record<string, unknown>)[each]
              : undefined;
          const has =
            map != null && typeof map === "object"
              ? (key: string): boolean => key in (map as object)
              : (): boolean => false;
          let live: readonly string[] | undefined;
          if (typeof spec.live === "function") {
            // a tool reading app code must survive app code throwing
            try {
              live = spec.live(slice);
            } catch {
              live = undefined;
            }
          }
          const list =
            live ??
            (map != null && typeof map === "object" ? Object.keys(map) : []);
          let n = 0;
          for (const key of list) {
            if (++n > MAX_INSTANCES) break;
            // no state for it (not loaded yet) — the boundary drops it too
            if (!has(key)) continue;
            const ipath = `${path}.${key}`;
            const ikeys = `${keys ? `${keys}.` : ""}${each}.${key}`;
            out.push(ipath);
            keyMap[ipath] = ikeys;
            // the instance repeats a component on the chain: a cycle — mark
            // where it repeats from (its first occurrence on this chain)
            if (spec.component && anc.has(spec.component))
              cycleMap[ipath] = ancPaths.get(spec.component) ?? "";
            walk(spec.component, ipath, ikeys, anc, ancPaths);
          }
        } else {
          const k = childKeys(spec);
          // keyMap is a component's OWN slice (a `key` child): a keyless
          // child merely sees its parent's slice — the panel walks up the
          // path for the nearest keyed ancestor instead
          if (typeof spec.key === "string" && spec.key && k) keyMap[path] = k;
          // the child repeats a component on the chain: a cycle — mark where
          // it repeats from (its first occurrence on this chain)
          if (spec.component && anc.has(spec.component))
            cycleMap[path] = ancPaths.get(spec.component) ?? "";
          walk(spec.component, path, k, anc, ancPaths);
        }
        const t =
          typeof spec.tag === "string" && spec.tag
            ? spec.tag
            : (spec.component as { tag?: unknown } | undefined)?.tag;
        if (typeof t === "string" && t) tagMap[path] = t;
      }
      for (const [pattern, spec] of Object.entries(c.routing ?? {})) {
        const child = routeName(pattern, spec);
        const path = prefix ? `${prefix}.${child}` : child;
        out.push(path);
        const each =
          typeof spec.each === "string" && spec.each ? spec.each : undefined;
        if (each) {
          groupList.push(path);
          const slice = at(keys);
          const map =
            slice != null && typeof slice === "object"
              ? (slice as Record<string, unknown>)[each]
              : undefined;
          const has =
            map != null && typeof map === "object"
              ? (key: string): boolean => key in (map as object)
              : (): boolean => false;
          let live: readonly string[] | undefined;
          if (typeof spec.live === "function") {
            try {
              live = spec.live(slice);
            } catch {
              live = undefined;
            }
          }
          const list =
            live ??
            (map != null && typeof map === "object" ? Object.keys(map) : []);
          let n = 0;
          for (const key of list) {
            if (++n > MAX_INSTANCES) break;
            if (!has(key)) continue;
            const ipath = `${path}.${key}`;
            const ikeys = `${keys ? `${keys}.` : ""}${each}.${key}`;
            out.push(ipath);
            keyMap[ipath] = ikeys;
            if (spec.component && anc.has(spec.component))
              cycleMap[ipath] = ancPaths.get(spec.component) ?? "";
            walk(spec.component, ipath, ikeys, anc, ancPaths);
          }
        } else {
          const k = childKeys(spec);
          // keyMap is a component's OWN slice (a `key` child): a keyless
          // child merely sees its parent's slice — the panel walks up the
          // path for the nearest keyed ancestor instead
          if (typeof spec.key === "string" && spec.key && k) keyMap[path] = k;
          if (spec.component && anc.has(spec.component))
            cycleMap[path] = ancPaths.get(spec.component) ?? "";
          walk(spec.component, path, k, anc, ancPaths);
        }
        const t =
          typeof spec.tag === "string" && spec.tag
            ? spec.tag
            : (spec.component as { tag?: unknown } | undefined)?.tag;
        if (typeof t === "string" && t) tagMap[path] = t;
      }
    };
    walk(opts.app, "", "", new Map(), new Map());
    return {
      components: out,
      tags: tagMap,
      compKeys: keyMap,
      eachGroups: groupList,
      cycles: cycleMap,
    };
  };

  /** The io maps as a plain hello payload, capped per direction. */
  const ioPayload = (): Record<string, DebugIO> => {
    const io: Record<string, DebugIO> = {};
    const list = (
      m: Map<string, { n: number; at: number; summary?: string }>,
    ): DebugIOEntry[] =>
      [...m.entries()]
        .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
        .slice(0, MAX_IO_LIST)
        .map(([id, v]) => ({
          id,
          n: v.n,
          at: v.at,
          ...(v.summary === undefined ? {} : { summary: v.summary }),
        }));
    for (const [path, m] of ioIn) io[path] = { input: list(m), output: [] };
    for (const [path, m] of ioOut) {
      const cur = io[path] ?? { input: [], output: [] };
      cur.output = list(m);
      io[path] = cur;
    }
    return io;
  };

  const sendHello = (): void => {
    const state: Record<string, unknown> = {};
    const history: Record<string, DebugTimelineEntry[]> = {};
    const redo: Record<string, number> = {};
    if (store) {
      const s = store.getState();
      try {
        if ((JSON.stringify(s) ?? "").length <= MAX_STATE_CHARS)
          state[appId] = cloneSafe(s);
      } catch {
        /* state is not serializable; the panel shows nothing for it */
      }
      history[appId] = store.history.map(entryOf);
      redo[appId] = redoStack.length;
      lastHistLen = store.history.length;
    }
    const comps = componentsOf();
    lastComps = JSON.stringify(comps);
    const apps: DebugAppInfo[] = [
      {
        id: appId,
        name,
        plugins: [...pluginNames],
        hasStore: !!store,
        ...(tracker && { stateEpoch: tracker.epoch }),
        components: comps.components,
        ...(Object.keys(comps.tags).length ? { tags: comps.tags } : {}),
        ...(Object.keys(comps.compKeys).length
          ? { compKeys: comps.compKeys }
          : {}),
        ...(comps.eachGroups.length ? { eachGroups: comps.eachGroups } : {}),
        ...(Object.keys(comps.cycles).length ? { cycles: comps.cycles } : {}),
      },
    ];
    const from = Math.max(0, events.length - MAX_REPLAY);
    const hello: HelloMsg = {
      source: SOURCE_AGENT,
      type: "hello",
      v: AGENT_VERSION,
      apps,
      state,
      history,
      redo,
      replay: events.slice(from),
      dropped: from,
      io: ioPayload(),
    };
    // The replay carries everything; a pending flush would only duplicate it.
    sent = events.length;
    flushScheduled = false;
    host.postMessage(hello, "*");
  };

  // A one-shot, local picker. No node, text, URL or native event crosses
  // the bridge. Only the plugin that owns the element can describe it.
  type ElementInspector = {
    inspectElement?(element: Element):
      | {
          label: string;
          createdBy?: EffectOrigin;
          updatedBy?: EffectOrigin;
          listeners: {
            type: string;
            message: string;
            registeredBy?: EffectOrigin;
          }[];
        }
      | undefined;
  };
  const inspectors: ElementInspector[] = [];
  let stopPicking: (() => void) | undefined;
  function pick() {
    stopPicking?.();
    if (typeof document === "undefined") return;
    const finish = (result: Inspection | null) => {
      stopPicking?.();
      host.postMessage(
        {
          source: SOURCE_AGENT,
          batch: [],
          inspection: { appId, result },
        } satisfies BatchMsg,
        "*",
      );
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(null);
    };
    const click = (ev: MouseEvent) => {
      if (!(ev.target instanceof Element)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      for (const p of inspectors) {
        const info = p.inspectElement?.(ev.target);
        if (!info) continue;
        finish({
          label: info.label,
          createdBy: uidOf(info.createdBy),
          updatedBy: uidOf(info.updatedBy),
          listeners: info.listeners.map((l) => ({
            ...l,
            registeredBy: uidOf(l.registeredBy),
          })),
        });
        return;
      }
      finish(null);
    };
    const timer = setTimeout(() => finish(null), 15000);
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    stopPicking = () => {
      clearTimeout(timer);
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", key, true);
      stopPicking = undefined;
    };
  }
  cleanup.push(() => stopPicking?.());
  const command = (ev: { data?: unknown }) => {
    if (disposed) return;
    const d = ev.data as
      | {
          source?: string;
          cmd?: string;
          appId?: string;
          steps?: number;
          timestamp?: number;
          path?: string;
        }
      | undefined;
    if (!d || d.source !== SOURCE_PANEL) return;
    // `hello` is answered by every agent; commands target one app.
    if (d.cmd !== "hello" && d.appId !== undefined && d.appId !== appId) return;
    switch (d.cmd) {
      case "playground": {
        if (
          !dev ||
          d.appId !== appId ||
          !d.steps ||
          typeof document === "undefined"
        )
          break;
        if ("origin" in ev && ev.origin !== location.origin) break;
        const batch = captures.get(d.steps);
        const selected =
          d.path === undefined
            ? batch?.at(-1)
            : batch?.find((c) => c.path === d.path);
        if (!selected) {
          window.alert("Capture expired. Select a more recent message.");
          break;
        }
        void import("../playground/open.ts")
          .then(({ openPlayground }) => {
            if (disposed) return;
            closePlayground?.();
            closePlayground = openPlayground(
              [...captures.values()].flat(),
              selected,
            );
          })
          .catch((error) =>
            console.error("Could not open Pavlus Playground", error),
          );
        break;
      }
      case "inspect":
        if (d.appId === appId) pick();
        break;
      case "cancelInspect":
        stopPicking?.();
        break;
      case "hello":
        sendHello();
        break;
      case "undo": {
        if (!perform) break;
        const hist = store?.history ?? [];
        const n = Math.min(Math.max(1, d.steps ?? 1), hist.length);
        for (let i = 0; i < n; i++)
          redoStack.push(hist[hist.length - 1 - i]!.effect);
        control({ plugin: "store", type: "undo", steps: n });
        break;
      }
      case "redo": {
        const change = redoStack.pop();
        if (change) control(change);
        break;
      }
      case "restoreTo":
        redoStack.length = 0;
        control({
          plugin: "store",
          type: "restoreTo",
          timestamp: Number(d.timestamp),
        });
        break;
    }
  };
  host.addEventListener("message", command);

  const debugPlugin: Plugin = {
    // A lifetime for the bridge. All recording happens in the trace above.
    handle() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      perform = undefined;
      host.removeEventListener?.("message", command);
      for (const remove of cleanup) remove();
      cleanup.length = 0;
    },
  };

  function timedHandle(name: string, p: Plugin<any>) {
    pluginNames.push(name);
    if (typeof (p as ElementInspector).inspectElement === "function")
      inspectors.push(p as ElementInspector);
    if (name === "store") store = p as StorePlugin<any>;
    const original = p.handle;
    return (effect: Effect, c: Dispatch): void => {
      const rec = timings.get(effect);
      // app.perform() can write to the store between two messages.
      if (p === store && !rec && !handlingStep) lastMsgId = null;
      const t0 = mono();
      try {
        original.call(p, effect, c);
      } finally {
        if (rec) {
          rec.dur = ms(mono() - t0);
          timings.delete(effect);
        }
      }
    };
  }

  // Forward methods to the original instance, including private class fields.
  function decorate(name: string, p: Plugin<any>) {
    return {
      replies: p.replies,
      handle: timedHandle(name, p),
      ...("bindState" in p &&
        typeof p.bindState === "function" && {
          bindState: p.bindState.bind(p),
        }),
      init: p.init?.bind(p),
      dispose: p.dispose?.bind(p),
      ...("getState" in p &&
        typeof p.getState === "function" && {
          getState: p.getState.bind(p),
        }),
    };
  }

  // Compatibility for applications that already install the agent manually.
  const watch = (plugins: PluginMap): void => {
    for (const [name, p] of Object.entries(plugins)) {
      if (p === debugPlugin) continue;
      const original = p.handle;
      p.handle = timedHandle(name, p);
      const wrapped = p.handle;
      cleanup.push(() => {
        if (p.handle === wrapped) p.handle = original;
      });
    }
  };

  try {
    const g = globalThis as { __pavlusDebug?: unknown[] };
    const list = (g.__pavlusDebug ??= []);
    const item = { id: appId, events };
    list.push(item);
    cleanup.push(() => {
      const index = list.indexOf(item);
      if (index !== -1) list.splice(index, 1);
    });
  } catch {
    /* not a real environment */
  }

  return {
    plugin: debugPlugin,
    traceFetch: http?.fetchTrace,
    onStep: Object.assign(onStep, {
      trace: true as const,
      connect: (run: (effect: Effect) => void) => {
        perform = run;
      },
      direct,
      observeHandler: tracker?.observeHandler,
    }),
    watch,
    decorate,
    agent: {
      id: appId,
      recorded: () => events.length,
    },
  };
}

/** Wrap the client factory once. Each app owns its recorder and cleanup. */
export function withDevTools(
  create: typeof createApp,
  options: DebugOptions & { enabled?: boolean } = {},
  host?: DebugHost,
): typeof createApp {
  const enabled = options.enabled ?? isDevelopment();
  if (!enabled) return create;
  return function start<S>(config: CreateAppOptions<S>) {
    const { onStep } = config;
    if (onStep?.trace || Object.hasOwn(config.plugins, "debug"))
      throw new Error("pavlus: DevTools already configured");
    const debug = createPavlusDebug({ ...options, app: config.app }, host);
    try {
      const record = onStep
        ? Object.assign(
            (msg: Message, effects: Effect[], trace?: StepTrace) => {
              onStep(msg, effects);
              debug.onStep(msg, effects, trace);
            },
            debug.onStep,
          )
        : debug.onStep;
      return create<S>({
        ...config,
        plugins: {
          ...Object.fromEntries(
            Object.entries(config.plugins).map(([name, p]) => [
              name,
              debug.decorate(name, p),
            ]),
          ),
          debug: debug.plugin,
        },
        onStep: record,
      });
    } catch (error) {
      // Creation can fail before the debug plugin's init hook runs.
      debug.plugin.dispose?.();
      throw error;
    }
  };
}
