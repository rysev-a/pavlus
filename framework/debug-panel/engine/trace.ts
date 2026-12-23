import { type Effect, type Message, type Plugin } from "@pavlus/core";
import {
  evaluate,
  type Evaluation,
  ownership,
  plain,
  scopedDispatch,
  type VisitChild,
} from "./scope.ts";
import {
  HostEngine,
  type HostContext,
  type HostOptions,
  type AppFn,
  type PluginMap,
} from "./host.ts";
import { inputs } from "./dispatch.ts";
import type {
  Diagnostic,
  EffectObserver,
  EffectOrigin,
  EventOrigin,
  HandlerVisit,
  InputDispatch,
  ObserveHandler,
  ReplySource,
  StepTrace,
  TraceInput,
} from "./types.ts";

export type StepListener = ((
  message: Message,
  effects: Effect[],
  trace?: StepTrace,
) => void) & {
  trace?: boolean;
  connect?: (perform: (effect: Effect) => void) => void;
  observeHandler?: ObserveHandler;
  direct?: (
    effect: Effect,
    observer: EffectObserver,
  ) => EffectOrigin | undefined;
};

export interface DevEngineOptions<S> extends HostOptions<S> {
  onStep?: StepListener;
  onDiagnostic?: (event: Diagnostic) => void;
}

interface TraceContext extends HostContext {
  cause?: EffectOrigin;
  event?: EventOrigin;
  source?: ReplySource;
}

function childVisits(trace: StepTrace, observe?: ObserveHandler): VisitChild {
  let path = "";
  return function visit<S>(
    name: string,
    message: Message,
    state: S,
    subject?: unknown,
  ) {
    if (trace.visits.length >= 500) return;
    const parent = path;
    path = parent ? parent + "." + name : name;
    const visit: HandlerVisit = { kind: "in", path, message, state };
    if (subject) Object.defineProperty(visit, "subject", { value: subject });
    trace.visits.push(visit);
    const handler = observe?.(visit);
    const finish = (effects: Effect[]) => {
      const result = handler ? handler.finish(effects) : effects;
      trace.visits.push({ kind: "out", path, effects: result });
      path = parent;
      return result;
    };
    finish.state = handler ? (handler.state as S) : state;
    return finish;
  };
}

function eventOf(
  plugin: string,
  input: TraceInput,
  origin?: EffectOrigin,
): EventOrigin {
  const { subscription, type, label, detail } = input;
  return {
    type,
    plugin,
    ...(label !== undefined && { label }),
    ...(detail && { detail: { ...detail } }),
    registeredBy: subscription === true ? origin : subscription,
  };
}

/** The production queue, plugin lifecycle and state ownership are inherited. */
export class DevEngine<S = unknown> extends HostEngine<S> {
  private readonly onStep?: StepListener;
  private readonly diagnose?: (event: Diagnostic) => void;
  private sequence = 0;
  private step?: StepTrace;
  private messageId?: string;

  constructor(
    app: AppFn<S>,
    plugins: PluginMap,
    options: DevEngineOptions<S> = {},
  ) {
    super(app, plugins, options);
    this.onStep = options.onStep;
    this.diagnose = options.onDiagnostic;
    // Only the observer needs to associate startup events with a plugin name.
    this.plugins.init = (name, plugin) => plugin.init?.(this.reply(name));
    this.onStep?.connect?.(this.perform);
  }

  protected override runHandler(
    message: Message,
    state: S,
    context: TraceContext,
  ) {
    const { cause, event } = context;
    const { handler: app, onStep } = this;
    const root: HandlerVisit = { kind: "in", path: "", message, state };
    const step: StepTrace | undefined = onStep?.trace
      ? { seq: ++this.sequence, cause, event, scopes: [], visits: [root] }
      : undefined;
    const observer = step && onStep?.observeHandler?.(root);
    this.messageId = message.id;
    this.step = step;
    try {
      const call: Evaluation = {
        plugins: this.plugins.registry,
        visitChild: step && childVisits(step, onStep?.observeHandler),
      };
      const produced = evaluate(
        () =>
          observer
            ? observer.finish(app(message, observer.state as S))
            : app(message, state),
        call,
      );
      if (call.handled === false && !produced.length)
        this.diagnose?.({
          type: "unhandled-message",
          messageId: message.id,
          ...(context.source && { source: context.source }),
        });
      const effects = produced.map(plain);
      if (step) {
        step.scopes = produced.map(
          (effect) =>
            ownership(effect)
              ?.map((b) => b.name)
              .join(".") ?? "",
        );
        step.visits.push({ kind: "out", path: "", effects });
      }
      if (step) onStep?.(message, effects, step);
      else onStep?.(message, effects);
      // Hand the plugin the same public object the observer saw.
      for (let i = 0; i < produced.length; i++) {
        this.applyOwned(
          effects[i],
          ownership(produced[i]),
          (plugin, effect, signal, scope) =>
            this.handle(plugin, effect, signal, scope, i),
        );
      }
    } finally {
      this.step = undefined;
      this.messageId = undefined;
      step?.after?.(state, this.getState());
    }
  }

  protected override handle(
    plugin: Plugin<any>,
    effect: Effect,
    signal?: AbortSignal,
    scope = "",
    index?: number,
  ) {
    const step = index === undefined ? undefined : this.step;
    const observer: EffectObserver = step ?? {};
    const origin = step
      ? { seq: step.seq, index: index!, plugin: effect.plugin }
      : this.onStep?.trace
        ? this.onStep.direct?.(effect, observer)
        : undefined;
    const dispatch = this.reply(effect.plugin, signal, scope, origin, effect);
    if (!observer.afterEffect) return plugin.handle(effect, dispatch);
    const before = this.getState();
    try {
      plugin.handle(effect, dispatch);
    } finally {
      observer.afterEffect(origin?.index ?? 0, before, this.getState());
    }
  }

  protected override reply(
    name: string,
    signal = this.scopes.signal,
    scope = "",
    origin?: EffectOrigin,
    effect?: Effect,
  ): InputDispatch {
    if (!this.onStep?.trace && !this.diagnose)
      return super.reply(name, signal, scope);
    const messageId = effect ? this.messageId : undefined;
    const source =
      effect && this.diagnose
        ? {
            plugin: name,
            type: effect.type,
            scope,
            messageId,
            ...(typeof effect.id === "string" && { id: effect.id }),
          }
        : undefined;
    const trace = this.onStep?.trace ? { origin } : undefined;
    const dispatch: InputDispatch = (message, input) => {
      const context: TraceContext = { signal, source };
      if (trace) {
        context.cause = input?.subscription ? undefined : origin;
        if (input) context.event = eventOf(name, input, origin);
      }
      this.dispatchReply(message, context);
    };
    inputs.set(dispatch, { trace, messageId, diagnose: this.diagnose });
    return scopedDispatch(dispatch, signal, scope);
  }
}
