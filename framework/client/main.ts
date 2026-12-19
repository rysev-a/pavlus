/**
 * Pavlus: a framework where application code is 100% pure functions and all
 * side effects (DOM, HTTP, time, storage...) live in plugins.
 *
 * - `createApp` wires a pure `app(message, state) => effects[]` to plugins.
 * - Components compose with `compose`, `mapMessage`, `mapEffects`, `namespace`.
 * - Templates (`*.pavlus`) are compiled by the Vite plugin from
 *   `@pavlus/client/vite` into pure `render` / `diff` functions.
 *
 * Plugins are separate entry points, e.g.
 * `@pavlus/client/plugins/dom`.
 *
 * @module
 */

export type {
  Children,
  ChildSpec,
  ComponentCtx,
  ComponentFn,
  ComponentLike,
  ComponentTrace,
  Handler,
  NamespaceOptions,
  ViewOfOptions,
} from "./src/component/mod.ts";
export {
  attachChild,
  Component,
  compose,
  mapEffects,
  mapMessage,
  namespace,
  paintOnWrite,
  setComponentTrace,
  toHandler,
  viewOf,
  withLogging,
} from "./src/component/mod.ts";
export type {
  TextValue,
  DomMessage,
  Click,
  Input,
  Change,
} from "./src/template/contracts.ts";
export type { App, CreateAppOptions } from "./src/core/mod.ts";
export { createApp, defineHandlers, definePlugin } from "./src/core/mod.ts";
export type {
  MessageOf,
  EffectOf,
  Handlers,
  TypedHandler,
  TypedApp,
} from "./src/core/mod.ts";
export type {
  AppFn,
  Diagnostic,
  ReplySource,
  StepTrace,
  HandlerVisit,
  ObserveHandler,
  EffectObserver,
  EffectOrigin,
  EventOrigin,
  TraceInput,
  DomEventInfo,
  Effect,
  Message,
  Plugin,
  PluginContext,
  StatefulPlugin,
} from "./src/core/types.ts";
export type { Route, RouteSpec, Routing } from "./src/routing/mod.ts";
export { matchRoute, routeName } from "./src/routing/mod.ts";
export type {
  ElementVNode,
  EventMsg,
  MarkerVNode,
  Patch,
  TextVNode,
  View,
  VNode,
} from "./src/runtime/vnode.ts";
export { toHtml } from "./src/runtime/vnode.ts";
export { renderToString, reviveState, serializeState } from "./src/ssr/mod.ts";

/** Template events are messages. Check only their first argument, before dispatch. */
export type TemplateTargets<
  H,
  Table = import("@pavlus/core").HandlerTable<H>,
> = {
  [
    K in keyof Table & string as K extends
      "dispatch" | "view" | "children" | "routing" | `_${string}`
      ? never
      : Table[K] extends (...args: any[]) => unknown
        ? K extends `${infer Prefix}.*`
          ? `${Prefix}.${string}`
          : K extends "*"
            ? string
            : K
        : never
  ]: Table[K] extends (...args: infer A) => unknown
    ? (message: A extends [] ? unknown : A[0]) => void
    : never;
};
