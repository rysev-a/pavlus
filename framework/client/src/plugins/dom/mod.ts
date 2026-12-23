import { lifetimeOf } from "@pavlus/devtools/scope";
import { debugInfo } from "@pavlus/devtools/dispatch";
import type { EffectOrigin, InputDispatch } from "@pavlus/devtools";
import type { ListMove } from "../../component/list-drag.ts";
import { bindReorder } from "./reorder.ts";
import { scopedResources } from "../scoped.ts";
import type { Effect, Message, Plugin } from "../../core/types.ts";
import {
  type EventMsg,
  type Patch,
  RENDER_END,
  RENDER_START,
  type View,
  type ViewChange,
  type VNode,
} from "../../runtime/vnode.ts";

export type DomEffect =
  | { plugin: "dom"; type: "commit"; target?: string | Element }
  | {
      plugin: "dom";
      type: "mount";
      /** CSS selector or element. */
      target: string | Element;
      /** A compiled template; for a component, `viewOf(component)`. */
      view: View;
      /** Message id dispatched once the view is in the DOM. */
      onMounted?: string;
    }
  | { plugin: "dom"; type: "unmount"; target: string | Element }
  | {
      plugin: "dom";
      type: "update";
      /**
       * The changes a component's view diff computed — which nodes get new
       * text, attributes, event listeners, what is inserted and removed.
       * Applied as-is: the plugin never re-diffs and never reads the state.
       */
      patches: Patch[];
      /**
       * The mount the patches belong to. Omitted (by a component that paints
       * itself) when the patches are scoped to the application's only mount.
       */
      target?: string | Element;
    }
  | { plugin: "dom"; type: "focus"; target: string | Element }
  | { plugin: "dom"; type: "blur"; target: string | Element }
  | { plugin: "dom"; type: "watch"; selector: string; onSuccess: string }
  | { plugin: "dom"; type: "wheel"; selector: string; onSuccess: string }
  | { plugin: "dom"; type: "drag"; onSuccess: string; rel?: string };

/**
 * The sensors of the plugin, as an effector: effects a template asks for while
 * it runs (the size of a box, a wheel turned over it, a drag that follows the
 * pointer). The rendering effects are built with the {@link DomPlugin} statics.
 */
export const domEffector = {
  /**
   * Replies `{ w, h }` (the size of the element that matches `selector`, in px) now
   * and each time it changes: a drawing that fills its box needs to know the box.
   */
  watch: (selector: string, onSuccess: string): DomEffect => ({
    plugin: "dom",
    type: "watch",
    selector,
    onSuccess,
  }),
  /**
   * Replies `{ dx, dy, x, y, w, h, zoom }` for the wheel turned over the element:
   * `dx` and `dy` are the raw deltas, `x`, `y` are the pointer in px from the
   * element's corner, and `zoom` says Shift, Cmd or Ctrl (a pinch on a trackpad)
   * was held. The page does not scroll for a wheel over the element — it belongs
   * to the element, whatever the modifiers; a wheel over anything else is the
   * page's. A pinch of two fingers on the element is the same message (a wheel
   * of the right size), with `mx`, `my`: how far the fingers moved together.
   */
  wheel: (selector: string, onSuccess: string): DomEffect => ({
    plugin: "dom",
    type: "wheel",
    selector,
    onSuccess,
  }),
  /**
   * A drag that follows the pointer wherever it goes, off the element too: replies
   * `{ x, y, done, over }` (px of the window) for each move, and once more with `done`.
   * `over` is the `data-drop` of the element under the pointer (or of its closest ancestor
   * that has one), else null: what the thing being dragged is over. With `rel` (a selector)
   * it also says where the pointer is on that element: `{ rx, ry, inside }`, px from its
   * corner, and whether it is within it.
   */
  drag: (onSuccess: string, rel?: string): DomEffect => ({
    plugin: "dom",
    type: "drag",
    onSuccess,
    ...(rel ? { rel } : {}),
  }),
};

export interface DomPluginOptions {
  /** Optional store hints for the exact snapshot pair being committed. */
  changesBetween?: (
    previous: unknown,
    next: unknown,
  ) => readonly ViewChange[] | undefined;
  /** Defaults to the global `document`. */
  document?: Document;
}

export interface DomStats {
  mounts: number;
  /** Live nodes inside mount boundaries, counted on demand. */
  nodes: number;
  /** Live event bindings, excluding retired list and mount scopes. */
  listeners: number;
}

interface Listening {
  /** Latest message per event type; the DOM listener reads it on every event. */
  msgs: Map<string, EventMsg>;
  fns: Map<string, EventListener>;
  origins?: Map<string, EffectOrigin>;
}

// A retained event target keeps only the lifetime chain, never siblings.
interface Lifetime {
  active: boolean;
  parent?: Lifetime;
  positional?: boolean;
  passive?: boolean;
}

function active(life: Lifetime | undefined): boolean {
  for (; life; life = life.parent) if (!life.active) return false;
  return true;
}

function mountLife(view: View): Lifetime {
  return {
    active: true,
    positional: view.meta?.positional,
    passive: view.meta?.passive,
  };
}

// Older compiled modules and independently scoped child patches supply labels.
// Keep them on their own nodes only. No mount retains an ID-to-node index.
const label = Symbol("pavlus.address");
type Labelled = Node & { [label]?: string };

interface Instance {
  container: Element;
  unbind?: () => void;
  start: Comment;
  end: Comment;
  view: View;
  life: Lifetime;
  /** The state the instance was last rendered or repainted with. */
  state: unknown;
}

/**
 * The only code that touches the DOM. Mounts compiled views, applies the
 * patches it is given — the ones a component's view diff computed — and owns
 * every event listener it adds. An explicit commit asks the mounted view to
 * diff its last rendered snapshot against the current state.
 *
 * A component paints itself in a handler (usually `paint`, the answer of a
 * store write): it diffs its own view and returns `DomPlugin.update(patches)`
 * with no target and node ids relative to itself. Every child boundary it
 * passes through ({@link namespace}) scopes the ids to where the child is
 * embedded, so by the time the effect reaches the plugin the ids address
 * nodes of the one mount.
 *
 * The instance methods are the executor API (what an effect asks for); the
 * static methods build the effects themselves:
 *
 * ```ts
 * import { DomPlugin } from "@pavlus/client/plugins/dom";
 *
 * // in a handler, as an effect:
 * return [DomPlugin.update(patches)];
 * // register under the key used by DomPlugin.update:
 * createApp({ app, plugins: { store, dom: new DomPlugin() }, mount: "#app" });
 * ```
 */
export class DomPlugin implements Plugin<DomEffect> {
  private readonly doc: Document;
  private readonly instances = new Map<Element, Instance>();
  private readonly lives = new WeakMap<Node, Lifetime>();
  private readonly lists = new WeakMap<Node, Lifetime>();
  private readonly listening = new WeakMap<Node, Listening>();

  private tracked?: WeakMap<
    Node,
    {
      life: Lifetime;
      id: number;
      createdBy?: EffectOrigin;
      updatedBy?: EffectOrigin;
    }
  >;
  private serial = 0;

  // Identities survive list moves, and disappear with their nodes. Never
  // retain nodes, event objects or application payloads in the recording.
  private describe(el: Element) {
    const tag = el.localName || "element";
    const id = this.tracked?.get(el)?.id;
    return (
      (el.id ? tag + "#" + el.id.slice(0, 100) : tag) + (id ? " · " + id : "")
    );
  }

  inspectElement(el: Element) {
    const node = this.tracked?.get(el);
    if (!node || !active(node.life)) return;
    const handlers = this.listening.get(el);
    return {
      label: this.describe(el),
      createdBy: node.createdBy,
      updatedBy: node.updatedBy,
      listeners: Array.from(handlers?.msgs ?? [], ([type, message]) => ({
        type,
        message: message.id,
        registeredBy: handlers?.origins?.get(type),
      })),
    };
  }
  private readState: () => unknown = () => undefined;
  bindState(read: () => unknown) {
    this.readState = read;
  }

  private dispatch: InputDispatch | undefined;
  /* --- sensors (watch / wheel / drag): one of each, the latest wins --- */
  private readonly resources = scopedResources<() => void>((off) => off());
  private offPointer: (() => void) | undefined;
  /** a second finger came down: the drag of the first one is over (cancelled where it was) */
  private cancelPointer: (() => void) | undefined;
  /** where the pointer last went down (px of the window): where a drag started */
  private pressed: { x: number; y: number } | undefined;
  private primaryDown = true;
  private offDragStart: (() => void) | undefined;
  private offDown: (() => void) | undefined;

  private readonly changesBetween: DomPluginOptions["changesBetween"];
  constructor(opts: DomPluginOptions = {}) {
    this.changesBetween = opts.changesBetween;
    this.doc = opts.document ?? globalThis.document;
  }

  /* -------------------------------------------------------- effect builders */

  /** Builds a `mount` effect: render `view` into `target`. */
  static mount(
    target: string | Element,
    view: View,
    options: { onMounted?: string } = {},
  ): DomEffect {
    return {
      plugin: "dom",
      type: "mount",
      target,
      view,
      ...(options.onMounted !== undefined && { onMounted: options.onMounted }),
    };
  }

  /** Builds an `unmount` effect: remove what is mounted at `target`. */
  static unmount(target: string | Element): DomEffect {
    return { plugin: "dom", type: "unmount", target };
  }

  /** Commit store writes at this position in the effect list. Use one paint strategy per mount. */
  static commit(target?: string | Element): DomEffect {
    return { plugin: "dom", type: "commit", target };
  }

  /** Builds an `update` effect: apply `patches` (see the instance method). */
  static update(patches: Patch[], target?: string | Element): DomEffect {
    return { plugin: "dom", type: "update", patches, target };
  }

  /**
   * Moves the patches of a component that paints itself into the scope of the
   * embed they pass through: node ids get `ids` in front (the `"/nid"` of the
   * `+Child#name` node), the event messages of `handler` patches get `ns` (the
   * `"name."` prefix). What a boundary above already scoped stays correct:
   * each level only adds its own segment in front.
   */
  static scopePatches(
    patches: Patch[],
    scope: { ids?: string; ns?: string },
  ): Patch[] {
    const id = (s: string): string =>
      scope.ids === undefined ? s : scope.ids + s;
    const msg = (m: EventMsg): EventMsg =>
      scope.ns === undefined ? m : { ...m, id: scope.ns + m.id };
    const vnodes = (ns: VNode[]): VNode[] =>
      ns.map((n) => {
        if (n.t === "marker") return { ...n, id: id(n.id) };
        if (n.t === "text")
          return n.id === undefined ? n : { ...n, id: id(n.id) };
        const events =
          scope.ns === undefined || Object.keys(n.events).length === 0
            ? n.events
            : Object.fromEntries(
                Object.entries(n.events).map(([k, m]) => [k, msg(m)]),
              );
        return {
          ...n,
          ...(n.listPrefix ? { listPrefix: id(n.listPrefix) } : {}),
          id: n.id === undefined ? undefined : id(n.id),
          events,
          children: vnodes(n.children),
        };
      });
    const placement = (p: { parent: string } | { before: string }) =>
      "parent" in p ? { parent: id(p.parent) } : { before: id(p.before) };
    return patches.map((p): Patch => {
      switch (p.op) {
        case "clearChildren":
        case "text":
        case "attr":
        case "rmAttr":
        case "handler":
          return p.op === "handler"
            ? { ...p, id: id(p.id), msg: msg(p.msg) }
            : { ...p, id: id(p.id) };
        case "insert":
          return { ...p, ...placement(p), nodes: vnodes(p.nodes) };
        case "clear":
          return { ...p, from: id(p.from), to: id(p.to) };
        case "remove":
          return { ...p, from: id(p.from), to: id(p.to) };
        case "move":
          return {
            ...p,
            from: id(p.from),
            to: id(p.to),
            ...placement(p),
          };
      }
    });
  }

  /** Builds a `focus` effect: focus the first element matching `target`. */
  static focus(target: string | Element): DomEffect {
    return { plugin: "dom", type: "focus", target };
  }

  /** Builds a `blur` effect: remove focus from the first match of `target`. */
  static blur(target: string | Element): DomEffect {
    return { plugin: "dom", type: "blur", target };
  }

  /** Builds a `watch` effect; see {@link domEffector.watch}. */
  static watch(selector: string, onSuccess: string): DomEffect {
    return { plugin: "dom", type: "watch", selector, onSuccess };
  }

  /** Builds a `wheel` effect; see {@link domEffector.wheel}. */
  static wheel(selector: string, onSuccess: string): DomEffect {
    return { plugin: "dom", type: "wheel", selector, onSuccess };
  }

  /** Builds a `drag` effect; see {@link domEffector.drag}. */
  static drag(onSuccess: string, rel?: string): DomEffect {
    return {
      plugin: "dom",
      type: "drag",
      onSuccess,
      ...(rel ? { rel } : {}),
    };
  }

  /* ------------------------------------------------------- executor methods */

  /**
   * Renders `view` (a compiled template, or `viewOf(component)`) into
   * `target`, replacing whatever was mounted there, from the current state.
   * A server render in the container (`renderToString`) is hydrated: the
   * markup stays, listeners attach in place. `onMounted` is
   * dispatched once it is in the DOM.
   */
  mount(
    target: string | Element,
    view: View,
    options: {
      onMounted?: string;
      dispatch?: InputDispatch;
      state?: unknown;
    } = {},
  ): void {
    const dispatch = options.dispatch ?? this.dispatch;
    const container = this.resolve(target);
    if (this.instances.has(container)) this.unmount(container);
    const state = "state" in options ? options.state : this.readState();
    const nodes = view.render(state);
    const server = DomPlugin.serverRender(container);
    const inst: Instance = {
      container,
      start: server?.start ?? this.doc.createComment(RENDER_START),
      end: server?.end ?? this.doc.createComment(RENDER_END),
      view,
      life: mountLife(view),
      state,
    };
    const signal = lifetimeOf(dispatch)?.signal;
    if (signal) {
      const remove = () => {
        if (this.instances.get(container) === inst) this.unmount(container);
      };
      signal.addEventListener("abort", remove, { once: true });
      inst.unbind = () => signal.removeEventListener("abort", remove);
    }
    // A server render in the container (`renderToString`) is hydrated: the
    // markup stays, listeners are attached in place.
    if (server) {
      try {
        let cursor: Node | null = server.start.nextSibling;
        for (const v of nodes)
          cursor = this.adopt(
            v,
            cursor,
            container,
            inst.life,
            debugInfo(dispatch)?.trace?.origin,
          );
        if (cursor !== server.end)
          this.mismatch("extra content after the render");
        this.instances.set(container, inst);
        if (options.onMounted) dispatch?.({ id: options.onMounted });
        return;
      } catch (e) {
        if (!(e instanceof Mismatch)) throw e;
        console.warn(
          `pavlus/dom: the server render does not match the view (${(e as Error).message}); rendering afresh`,
        );
        inst.life.active = false;
        this.removeRange(server.start, server.end, true);
        inst.life = mountLife(view);
        inst.start = this.doc.createComment(RENDER_START);
        inst.end = this.doc.createComment(RENDER_END);
      }
    }
    container.appendChild(inst.start);
    for (const v of nodes)
      container.appendChild(
        this.build(v, inst.life, null, debugInfo(dispatch)?.trace?.origin),
      );
    container.appendChild(inst.end);
    this.instances.set(container, inst);
    if (options.onMounted) dispatch?.({ id: options.onMounted });
  }

  /** Removes what was mounted into `target`, with all its listeners. */
  unmount(target: string | Element): void {
    const container = this.resolve(target);
    const inst = this.instances.get(container);
    if (!inst) return;
    inst.unbind?.();
    inst.life.active = false;
    this.removeRange(inst.start, inst.end, true);
    this.instances.delete(container);
  }

  /**
   * Applies the patches a component's view diff computed. Without a target
   * the patches belong to the application's only mount — there must be
   * exactly one. Throws when there is nothing (or not exactly one) to apply
   * them to.
   */
  update(
    target: string | Element | undefined,
    patches: Patch[],
    origin?: EffectOrigin,
  ): void {
    this.apply(patches, this.instanceFor(target), origin);
  }

  private instanceFor(target?: string | Element): Instance {
    let inst: Instance | undefined;
    if (target === undefined) {
      if (this.instances.size !== 1) {
        throw new Error(
          `pavlus/dom: an update without a target needs exactly one mount, found ${this.instances.size}`,
        );
      }
      inst = this.instances.values().next().value;
    } else {
      const el =
        typeof target === "string" ? this.doc.querySelector(target) : target;
      inst = el ? this.instances.get(el) : undefined;
    }
    if (!inst)
      throw new Error(`pavlus/dom: nothing mounted at "${String(target)}"`);
    return inst;
  }

  /** Focuses the first element matching `target`. */
  focus(target: string | Element): void {
    this.elementAt(target)?.focus();
  }

  /** Removes focus from the first element matching `target`. */
  blur(target: string | Element): void {
    this.elementAt(target)?.blur();
  }

  stats(): DomStats {
    const stats = { nodes: 0, listeners: 0 };
    for (const i of this.instances.values()) {
      this.visit(i, (node) => {
        stats.nodes++;
        stats.listeners += this.listening.get(node)?.msgs.size ?? 0;
      });
    }
    return {
      mounts: this.instances.size,
      ...stats,
    };
  }

  /* -------------------------------------------------------- plugin surface */

  init(dispatch: InputDispatch) {
    this.dispatch = dispatch;
    if (debugInfo(dispatch)?.trace) this.tracked = new WeakMap();
    // Firefox starts a drag only when it has data: give every drag some
    if (!this.doc) return;
    const dragstart = (e: Event): void => {
      const t = e.target as Element | null;
      const dt = (e as DragEvent).dataTransfer;
      if (dt && t?.closest?.("[data-vb-drag]")) {
        dt.setData("text/plain", "vb");
        dt.effectAllowed = "copyMove";
      }
    };
    this.doc.addEventListener("dragstart", dragstart);
    this.offDragStart = () =>
      this.doc.removeEventListener("dragstart", dragstart);
    // a drag starts where the pointer went down, not where it first moved: a quick
    // drag may have only a move at the far end
    const down = (e: Event): void => {
      const p = e as PointerEvent;
      // a second finger is a pinch, not a press: no drag follows it
      this.primaryDown = p.isPrimary !== false;
      if (!this.primaryDown) return;
      if (typeof p.clientX === "number")
        this.pressed = { x: p.clientX, y: p.clientY };
    };
    this.doc.addEventListener("pointerdown", down, true);
    this.offDown = () =>
      this.doc.removeEventListener("pointerdown", down, true);
  }

  handle(effect: DomEffect, dispatch: InputDispatch) {
    switch (effect.type) {
      case "mount":
        return this.mount(effect.target, effect.view, {
          onMounted: effect.onMounted,
          dispatch,
        });
      case "unmount":
        return this.unmount(effect.target);
      case "commit": {
        const inst = this.instanceFor(effect.target);
        const next = this.readState();
        if (inst.state === next) return;
        const changes = this.changesBetween?.(inst.state, next);
        const patches = inst.view.diff(inst.state, next, changes);
        if (patches.length)
          this.apply(patches, inst, debugInfo(dispatch)?.trace?.origin);
        inst.state = next;
        return;
      }
      case "update":
        return this.update(
          effect.target,
          effect.patches,
          debugInfo(dispatch)?.trace?.origin,
        );
      case "focus":
        return this.focus(effect.target);
      case "blur":
        return this.blur(effect.target);
      case "watch":
        return this.watchEffect(effect, dispatch);
      case "wheel":
        return this.wheelEffect(effect, dispatch);
      case "drag":
        return this.dragEffect(effect, dispatch);
    }
  }

  dispose() {
    for (const c of [...this.instances.keys()]) this.unmount(c);
    this.offDragStart?.();
    this.offDown?.();
    this.resources.dispose();
    this.offPointer?.();
    this.cancelPointer = undefined;
    this.dispatch = undefined;
    this.tracked = undefined;
  }

  /* --------------------------------------------------------------- sensors */

  /** Replies the size of an element now and each time it changes. */
  private watchEffect(
    effect: Extract<DomEffect, { type: "watch" }>,
    dispatch: InputDispatch,
  ): void {
    // one watcher per selector: asking again replaces it
    this.resources.remove(dispatch, "watch:" + effect.selector);
    const el = this.doc.querySelector(effect.selector);
    const win = this.doc.defaultView;
    if (!el || !win) return;
    let last = "";
    const tell = (): void => {
      const r = el.getBoundingClientRect();
      const size = { w: Math.round(r.width), h: Math.round(r.height) };
      const key = `${size.w}x${size.h}`;
      if (key === last || size.w === 0 || size.h === 0) return;
      const first = !last;
      last = key;
      dispatch(
        { id: effect.onSuccess, payload: size },
        debugInfo(dispatch)?.trace && {
          type: first ? "measure" : "resize",
          label: this.describe(el),
          subscription: first ? undefined : true,
        },
      );
    };
    tell();
    // the box changes when the element does, and when the window does
    win.addEventListener("resize", tell);
    const RO = (win as unknown as { ResizeObserver?: typeof ResizeObserver })
      .ResizeObserver;
    const ro = RO ? new RO(tell) : undefined;
    ro?.observe(el);
    this.resources.set(dispatch, "watch:" + effect.selector, () => {
      win.removeEventListener("resize", tell);
      ro?.disconnect();
    });
  }

  /** The wheel (and a two-finger pinch) over an element, as messages. */
  private wheelEffect(
    effect: Extract<DomEffect, { type: "wheel" }>,
    dispatch: InputDispatch,
  ): void {
    this.resources.remove(dispatch, "wheel");
    const doc = this.doc;
    if (!doc) return;
    const fn = (e: Event): void => {
      const w = e as WheelEvent;
      const el = (w.target as Element | null)?.closest?.(effect.selector);
      if (!el) return;
      // the page does not scroll (or zoom) for a wheel over the element
      w.preventDefault();
      const r = el.getBoundingClientRect();
      dispatch(
        {
          id: effect.onSuccess,
          payload: {
            dx: w.deltaX,
            dy: w.deltaY,
            x: w.clientX - r.left,
            y: w.clientY - r.top,
            w: r.width,
            h: r.height,
            zoom: w.shiftKey || w.ctrlKey || w.metaKey,
          },
        },
        debugInfo(dispatch)?.trace && {
          type: "wheel",
          label: this.describe(el),
          subscription: true,
        },
      );
    };
    doc.addEventListener("wheel", fn, { passive: false, capture: true });
    // two fingers on the element are a pinch: the same message, as a wheel that
    // zooms in by the ratio of the distances (`dy` of a wheel is -ln(ratio) / 0.0018)
    let gap = 0;
    let mid: { x: number; y: number } | undefined;
    const middle = (t: TouchList): { x: number; y: number } => ({
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    });
    const spread = (t: TouchList): number =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: Event): void => {
      const t = (e as TouchEvent).touches;
      gap = t.length === 2 ? spread(t) : 0;
      mid = t.length === 2 ? middle(t) : undefined;
      // the first finger was dragging something (the board): it is the pinch now
      if (t.length === 2) this.cancelPointer?.();
    };
    const onTouch = (e: Event): void => {
      const t = (e as TouchEvent).touches;
      if (t.length !== 2) {
        gap = 0;
        mid = undefined;
        return;
      }
      const el = (t[0].target as Element | null)?.closest?.(effect.selector);
      if (!el) return;
      e.preventDefault();
      const now = spread(t);
      const at = middle(t);
      if (gap > 0 && now > 0) {
        const r = el.getBoundingClientRect();
        // zoom about where the fingers were; the fingers moving together carry the
        // board with them (`mx`, `my`: how far the middle of them went)
        dispatch(
          {
            id: effect.onSuccess,
            payload: {
              dy: -Math.log(now / gap) / 0.0018,
              x: (mid ?? at).x - r.left,
              y: (mid ?? at).y - r.top,
              mx: at.x - (mid ?? at).x,
              my: at.y - (mid ?? at).y,
              w: r.width,
              h: r.height,
              zoom: true,
            },
          },
          debugInfo(dispatch)?.trace && {
            type: "pinch",
            label: this.describe(el),
            subscription: true,
          },
        );
      }
      gap = now;
      mid = at;
    };
    const onEnd = (e: Event): void => {
      const t = (e as TouchEvent).touches;
      gap = t.length === 2 ? spread(t) : 0;
      mid = t.length === 2 ? middle(t) : undefined;
    };
    doc.addEventListener("touchstart", onStart, { passive: true });
    doc.addEventListener("touchmove", onTouch, { passive: false });
    doc.addEventListener("touchend", onEnd, { passive: true });
    doc.addEventListener("touchcancel", onEnd, { passive: true });
    this.resources.set(dispatch, "wheel", () => {
      doc.removeEventListener("wheel", fn, { capture: true });
      doc.removeEventListener("touchstart", onStart);
      doc.removeEventListener("touchmove", onTouch);
      doc.removeEventListener("touchend", onEnd);
      doc.removeEventListener("touchcancel", onEnd);
    });
  }

  /** A drag that follows the pointer wherever it goes, off the element too. */
  private dragEffect(
    effect: Extract<DomEffect, { type: "drag" }>,
    dispatch: InputDispatch,
  ): void {
    // the press was a second finger's: the first one's drag goes on (or is cancelled)
    if (!this.primaryDown) return;
    this.offPointer?.();
    const doc = this.doc;
    const win = doc?.defaultView;
    if (!doc || !win) return;
    const send = (
      at: { clientX: number; clientY: number },
      done: boolean,
      cancel = false,
    ): void => {
      const under = doc.elementFromPoint?.(at.clientX, at.clientY);
      const over = under?.closest?.("[data-drop]")?.getAttribute("data-drop");
      const box = effect.rel
        ? doc.querySelector(effect.rel)?.getBoundingClientRect()
        : undefined;
      dispatch(
        {
          id: effect.onSuccess,
          payload: {
            x: at.clientX,
            y: at.clientY,
            done,
            ...(cancel ? { cancel: true } : {}),
            over: over ?? null,
            ...(box
              ? {
                  rx: at.clientX - box.left,
                  ry: at.clientY - box.top,
                  inside:
                    at.clientX >= box.left &&
                    at.clientX <= box.right &&
                    at.clientY >= box.top &&
                    at.clientY <= box.bottom,
                }
              : {}),
          },
        },
        debugInfo(dispatch)?.trace && {
          type: cancel ? "pointercancel" : done ? "pointerup" : "pointermove",
          label: effect.rel,
          subscription: true,
        },
      );
    };
    // a second finger (a pinch) is not the pointer that is followed
    let last: { clientX: number; clientY: number } | undefined;
    const move = (e: Event): void => {
      if ((e as PointerEvent).isPrimary === false) return;
      last = e as PointerEvent;
      send(e as PointerEvent, false);
    };
    // the first sample is where the pointer went down, shaped like a
    // move: a click without a move still says where it was
    if (this.pressed) {
      send({ clientX: this.pressed.x, clientY: this.pressed.y }, false);
      last = { clientX: this.pressed.x, clientY: this.pressed.y };
      this.pressed = undefined;
    }
    const stop = (e: Event): void => {
      if ((e as PointerEvent).isPrimary === false) return;
      // the browser took the gesture (a scroll): it did not end where the pointer is
      send(e as PointerEvent, true, e.type === "pointercancel");
      this.offPointer?.();
      this.offPointer = undefined;
      this.cancelPointer = undefined;
    };
    this.cancelPointer = () => {
      if (last) send(last, true, true);
      this.offPointer?.();
      this.offPointer = undefined;
      this.cancelPointer = undefined;
    };
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", stop);
    win.addEventListener("pointercancel", stop);
    const clear = () => {
      lifetimeOf(dispatch)?.signal?.removeEventListener("abort", clear);
      if (this.offPointer === clear) {
        this.offPointer = undefined;
        this.cancelPointer = undefined;
      }
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", stop);
      win.removeEventListener("pointercancel", stop);
    };
    this.offPointer = clear;
    lifetimeOf(dispatch)?.signal?.addEventListener("abort", clear, {
      once: true,
    });
  }

  /* -------------------------------------------------------- DOM internals */

  private resolve(t: string | Element): Element {
    const el = typeof t === "string" ? this.doc.querySelector(t) : t;
    if (!el) throw new Error(`pavlus/dom: target "${String(t)}" not found`);
    return el;
  }

  private elementAt(t: string | Element): HTMLElement | null {
    return (
      typeof t === "string" ? this.doc.querySelector(t) : t
    ) as HTMLElement | null;
  }

  /** Live form state lives in properties; the attribute only seeds it. */
  private static readonly PROPS = new Set(["value", "checked", "selected"]);

  private static writeAttr(el: Element, name: string, value: string | null) {
    if (value === null) el.removeAttribute(name);
    else el.setAttribute(name, value);
    if (DomPlugin.PROPS.has(name) && name in el) {
      (el as unknown as Record<string, unknown>)[name] =
        name === "value" ? (value ?? "") : value !== null;
    }
  }

  private static snapshot(ev: Event): Message["event"] {
    const t = ev.target as HTMLInputElement | null;
    const info: NonNullable<Message["event"]> = { type: ev.type };
    if (t && "value" in t && typeof t.value === "string") info.value = t.value;
    if (t && "checked" in t && typeof t.checked === "boolean")
      info.checked = t.checked;
    if ("key" in ev) info.key = (ev as KeyboardEvent).key;
    return info;
  }

  private setHandler(
    life: Lifetime,
    el: Element,
    event: string,
    msg: EventMsg,
    origin?: EffectOrigin,
  ): void {
    let l = this.listening.get(el);
    if (!l) this.listening.set(el, (l = { msgs: new Map(), fns: new Map() }));
    l.msgs.set(event, msg);
    if (origin) (l.origins ??= new Map()).set(event, origin);
    else l.origins?.delete(event);
    if (l.fns.has(event)) return; // listener reads the latest message

    const fn = (ev: Event, move?: ListMove) => {
      if (!active(life)) return;
      const m = l!.msgs.get(event)!;
      if (m.prevent) ev.preventDefault();
      if (m.stop) ev.stopPropagation();
      this.dispatch?.(
        {
          id: m.id,
          payload: move ?? m.payload,
          event: DomPlugin.snapshot(ev),
        },
        debugInfo(this.dispatch)?.trace && {
          type: ev.type,
          label: this.describe(el),
          subscription: l!.origins?.get(event) ?? true,
          detail: {
            target: this.describe(
              ev.target && "localName" in ev.target
                ? (ev.target as Element)
                : el,
            ),
            listener: this.describe(el),
            trusted: ev.isTrusted,
          },
        },
      );
    };
    l.fns.set(event, fn);
    if (event === "reorder") bindReorder(el, () => active(life), fn);
    el.addEventListener(event, fn);
  }

  private childLife(parent: Lifetime, node: Node, list = false): Lifetime {
    if (parent.passive && !this.tracked) return parent;
    const life = { active: true, parent, positional: parent.positional };
    (list ? this.lists : this.lives).set(node, life);
    return life;
  }

  private mark(v: VNode, node: Node, life: Lifetime, origin?: EffectOrigin) {
    this.tracked?.set(node, { life, id: ++this.serial, createdBy: origin });
    if (!life.positional && v.id !== undefined)
      (node as Labelled)[label] = v.id;
  }

  private build(
    v: VNode,
    life: Lifetime,
    ns: string | null,
    origin?: EffectOrigin,
  ): Node {
    let node: Node;
    if (v.t === "text") node = this.doc.createTextNode(v.text);
    else if (v.t === "marker") node = this.doc.createComment("");
    else {
      const el = DomPlugin.create(this.doc, v.tag, ns);
      life = this.childLife(life, el);
      const childNs = DomPlugin.childNs(v.tag, ns);
      // Avoid allocating two entry arrays for every element in a bulk fill.
      for (const k in v.attrs)
        if (Object.hasOwn(v.attrs, k)) DomPlugin.writeAttr(el, k, v.attrs[k]);
      for (const ev in v.events)
        if (Object.hasOwn(v.events, ev))
          this.setHandler(life, el, ev, v.events[ev], origin);
      const only = v.children.length === 1 && v.children[0];
      // A single nonempty string creates exactly one Text child. Empty
      // bindings still need a real node to keep the compiled slots stable.
      if (
        life.positional &&
        !this.tracked &&
        only &&
        only.t === "text" &&
        only.text
      ) {
        el.textContent = only.text;
      } else {
        const children = v.listPrefix ? this.childLife(life, el, true) : life;
        for (const c of v.children)
          el.appendChild(this.build(c, children, childNs, origin));
      }
      node = el;
    }
    this.mark(v, node, life, origin);
    return node;
  }

  private static readonly SVG_NS = "http://www.w3.org/2000/svg";
  private static readonly MATH_NS = "http://www.w3.org/1998/Math/MathML";

  /**
   * An element for `tag` in (or under) the namespace `ns`: `svg` and `math`
   * open their own namespace, an element below an `svg` belongs to it (an
   * HTML `createElement` there would render but never work — gradients,
   * transforms and friends silently do nothing).
   */
  private static create(
    doc: Document,
    tag: string,
    ns: string | null,
  ): Element {
    if (tag === "svg") return doc.createElementNS(DomPlugin.SVG_NS, tag);
    if (tag === "math") return doc.createElementNS(DomPlugin.MATH_NS, tag);
    if (ns === DomPlugin.SVG_NS || ns === DomPlugin.MATH_NS)
      return doc.createElementNS(ns, tag);
    return doc.createElement(tag);
  }

  /** The namespace the children of `tag` under `ns` live in. */
  private static childNs(tag: string, ns: string | null): string | null {
    if (tag === "svg") return DomPlugin.SVG_NS;
    if (tag === "math") return DomPlugin.MATH_NS;
    if (tag === "foreignObject") return null; // HTML inside SVG
    return ns;
  }

  /** The comments `renderToString` put around a server render, if any. */
  private static serverRender(
    container: Element,
  ): { start: Comment; end: Comment } | null {
    let start: Comment | null = null;
    for (const n of container.childNodes) {
      if (n.nodeType !== 8) continue;
      const data = (n as Comment).data;
      if (data === RENDER_START) start = n as Comment;
      else if (data === RENDER_END && start)
        return { start, end: n as Comment };
    }
    return null;
  }

  private mismatch(what: string): never {
    throw new Mismatch(what);
  }

  /**
   * Hydration: adopts the DOM `node` for `v` (listeners attach in place, the markup is
   * already there) and returns the sibling to continue with. The HTML parser
   * merges adjacent text nodes and drops empty ones, so text is split or
   * inserted as needed. Anything else that differs is a `Mismatch`.
   *
   * One tolerance: an element the view sees as childless may hold exactly a
   * server render (`<!--pavlus-->…<!--/pavlus-->` filling it) — a parent
   * renders its slots empty and the mounted child fills them, so the
   * leftover markup is left for that mount to hydrate.
   */
  private adopt(
    v: VNode,
    node: Node | null,
    parent: Node,
    life: Lifetime,
    origin?: EffectOrigin,
  ): Node | null {
    let adopted: Node;
    if (v.t === "text") {
      if (v.text === "") {
        adopted = parent.insertBefore(this.doc.createTextNode(""), node);
        this.mark(v, adopted, life, origin);

        return node;
      }
      if (!node || node.nodeType !== 3)
        this.mismatch(`expected text "${v.text}"`);
      const text = node as Text;
      if (text.data !== v.text) {
        if (!text.data.startsWith(v.text))
          this.mismatch(`text "${text.data}" is not "${v.text}"`);
        text.splitText(v.text.length);
      }
      adopted = text;
    } else if (v.t === "marker") {
      if (!node || node.nodeType !== 8)
        this.mismatch(`expected a marker (${v.id})`);
      adopted = node!;
    } else {
      if (!node || node.nodeType !== 1 || (node as Element).localName !== v.tag)
        this.mismatch(`expected <${v.tag}>`);
      const el = node as Element;
      life = this.childLife(life, el);
      for (const [ev, msg] of Object.entries(v.events))
        this.setHandler(life, el, ev, msg, origin);
      let child: Node | null = el.firstChild;
      const children = v.listPrefix ? this.childLife(life, el, true) : life;
      for (const cv of v.children) {
        child = this.adopt(cv, child, el, children, origin);
      }
      if (child && v.children.length === 0 && this.slotRender(el, child))
        child = null;
      if (child) this.mismatch(`extra content in <${v.tag}>`);
      adopted = el;
    }
    this.mark(v, adopted, life, origin);

    return adopted.nextSibling;
  }

  /**
   * True when `from` starts the only content of `el` and that content is
   * exactly a server render: `<!--pavlus-->…<!--/pavlus-->` up to the end of
   * the element.
   */
  private slotRender(el: Element, from: Node): boolean {
    if (from.nodeType !== 8 || (from as Comment).data !== RENDER_START)
      return false;
    const last = el.lastChild;
    return (
      last !== from &&
      last !== null &&
      last.nodeType === 8 &&
      (last as Comment).data === RENDER_END
    );
  }

  private removeRange(from: Node, to: Node, inclusive: boolean) {
    let n: Node | null = inclusive ? from : from.nextSibling;
    const stop = inclusive ? to.nextSibling : to;
    while (n && n !== stop) {
      const next: Node | null = n.nextSibling;
      const life = this.lives.get(n);
      if (life) life.active = false;
      n.parentNode?.removeChild(n);
      n = next;
    }
  }

  private visit(inst: Instance, fn: (n: Node) => boolean | void) {
    for (
      let root = inst.start.nextSibling;
      root && root !== inst.end;
      root = root.nextSibling
    ) {
      const walker = this.doc.createTreeWalker(root);
      for (let node: Node | null = root; node; node = walker.nextNode())
        if (fn(node)) return node;
    }
  }

  private locate(inst: Instance, path: number[]): Node {
    let node: Node = inst.container;
    for (let depth = 0; depth < path.length; depth++) {
      const index = path[depth];
      let child: Node | null;
      if (depth === 0) {
        child = inst.start.nextSibling;
        for (let i = 0; i < index && child && child !== inst.end; i++)
          child = child.nextSibling;
      } else
        child = index === 0 ? node.firstChild : node.childNodes.item(index);
      if (!child || child === inst.end)
        throw Error("pavlus/dom: invalid path " + path.join("."));
      node = child;
    }
    return node;
  }

  private get(inst: Instance, id: string): Node {
    const node = this.visit(inst, (n) => (n as Labelled)[label] === id);
    if (!node) throw Error(`pavlus/dom: unknown node id "${id}"`);
    return node;
  }

  private insert(
    inst: Instance,
    parent: Node,
    ref: Node | null,
    nodes: VNode[],
    origin?: EffectOrigin,
  ) {
    const life = this.lists.get(parent) ?? this.lives.get(parent) ?? inst.life;
    const ns =
      parent.nodeType === 1
        ? DomPlugin.childNs(
            (parent as Element).localName,
            (parent as Element).namespaceURI,
          )
        : null;
    if (nodes.length === 1) {
      const first = this.build(nodes[0], life, ns, origin);
      parent.insertBefore(first, ref);
      return first;
    }
    const batch = this.doc.createDocumentFragment();
    for (const v of nodes) batch.appendChild(this.build(v, life, ns, origin));
    const first = batch.firstChild;
    parent.insertBefore(batch, ref);
    return first;
  }

  private move(parent: Node, from: Node, to: Node, ref: Node | null) {
    let node: Node | null = from;
    while (node) {
      const next: Node | null = node.nextSibling;
      parent.insertBefore(node, ref);
      if (node === to) return;
      node = next;
    }
  }

  // Read only the endpoints needed by this batch before moving anything.
  // A new anchor (-1) is the first node inserted by the previous operation.
  private applyRows(
    inst: Instance,
    patches: Patch[],
    start: number,
    origin?: EffectOrigin,
  ) {
    const first = patches[start];
    const path = first.at!;
    const parent = this.locate(inst, path);
    const { start: offset, width } = first.rows!;
    const child = (index: number) => {
      if (!path.length) return this.locate(inst, [index]);
      const node =
        index === 0 ? parent.firstChild : parent.childNodes.item(index);
      if (!node) throw Error("pavlus/dom: invalid row position " + index);
      return node;
    };
    const address = (row: number) => offset + width * row;
    const actions = [];
    let i = start;
    for (; i < patches.length; i++) {
      const p = patches[i],
        rows = p.rows;
      if (
        !rows ||
        (i > start && rows.first) ||
        rows.start !== offset ||
        p.at?.length !== path.length ||
        !path.every((value, k) => value === p.at![k])
      )
        break;
      const from =
        rows.source === undefined
          ? null
          : rows.last
            ? parent.lastChild
            : child(address(rows.source));
      const to =
        from && (rows.span ?? width) > 1
          ? child(address(rows.source!) + (rows.span ?? width) - 1)
          : from;
      const ref =
        "parent" in p || rows.before === undefined || rows.before === -1
          ? null
          : child(address(rows.before));
      actions.push({ p, from, to, ref });
    }
    let inserted: Node | null = null;
    for (const { p, from, to, ref } of actions) {
      const before = p.rows!.before === -1 ? inserted : ref;
      if (p.op === "remove") this.removeRange(from!, to!, true);
      else if (p.op === "move") this.move(parent, from!, to!, before);
      else if (p.op === "insert")
        inserted = this.insert(inst, parent, before, p.nodes, origin);
    }
    const record = this.tracked?.get(parent);
    if (record) record.updatedBy = origin;
    return i;
  }

  private apply(patches: Patch[], inst: Instance, origin?: EffectOrigin): void {
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      const at = inst.life.positional ? p.at : undefined;
      if (at && p.rows) {
        i = this.applyRows(inst, patches, i, origin) - 1;
        continue;
      }
      const node = at
        ? this.locate(inst, at)
        : this.get(
            inst,
            "id" in p
              ? p.id
              : "from" in p
                ? p.from
                : "parent" in p
                  ? p.parent
                  : p.before,
          );
      const changed =
        ("id" in p || "parent" in p) && node.nodeType === 1
          ? node
          : node.parentNode;
      const record = changed && this.tracked?.get(changed);
      if (record) record.updatedBy = origin;
      switch (p.op) {
        case "text":
          node.textContent = p.text;
          break;
        case "attr":
          DomPlugin.writeAttr(node as Element, p.name, p.value);
          break;
        case "rmAttr":
          DomPlugin.writeAttr(node as Element, p.name, null);
          break;
        case "handler":
          this.setHandler(
            this.lives.get(node) ?? inst.life,
            node as Element,
            p.event,
            p.msg,
            origin,
          );
          break;
        case "clearChildren": {
          const list = this.lists.get(node);
          if (list) {
            list.active = false;
            this.childLife(list.parent!, node, true);
          }
          (node as Element).replaceChildren();
          break;
        }
        case "insert": {
          const ref = "before" in p ? node : null;
          this.insert(inst, ref ? ref.parentNode! : node, ref, p.nodes, origin);
          break;
        }
        case "clear":
        case "remove":
          this.removeRange(
            node,
            at ? this.locate(inst, p.end!) : this.get(inst, p.to),
            p.op === "remove",
          );
          break;
        case "move": {
          const ref = "before" in p ? this.get(inst, p.before) : null;
          const parent =
            "parent" in p ? this.get(inst, p.parent) : ref!.parentNode!;
          this.move(parent, node, this.get(inst, p.to), ref);
          break;
        }
      }
    }
  }
}

class Mismatch extends Error {}
