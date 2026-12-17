import { scopedResources } from "../scoped.ts";
import type {
  Effect,
  EffectOrigin,
  Message,
  Plugin,
  PluginContext,
} from "../../core/types.ts";
import {
  type EventMsg,
  type Patch,
  RENDER_END,
  RENDER_START,
  type View,
  type VNode,
} from "../../runtime/vnode.ts";

export type DomEffect =
  | {
      plugin: "dom";
      type: "mount";
      /** CSS selector or element. */
      target: string | Element;
      /** A compiled template; for a component, `viewOf(component)`. */
      view: View;
      /** Message id dispatched once the view is in the DOM. */
      onMounted?: string;
      /**
       * For a view that cannot compute patches of its own (a direct view):
       * the plugin repaints the mount on every state change. Set by `createApp`
       * from the component's `updateDomOnStateChange`.
       */
      followState?: boolean;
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
  /** Defaults to the global `document`. */
  document?: Document;
}

export interface DomStats {
  mounts: number;
  /** Nodes tracked by id across all mounts. */
  nodes: number;
  /** Event listeners currently attached by the plugin. */
  listeners: number;
}

interface Listening {
  /** Latest message per event type; the DOM listener reads it on every event. */
  msgs: Map<string, EventMsg>;
  fns: Map<string, EventListener>;
  origins?: Map<string, EffectOrigin>;
}

interface Instance {
  container: Element;
  unbind?: () => void;
  start: Comment;
  end: Comment;
  view: View;
  nodes: Map<string, Node>;
  /** The state the instance was last rendered or repainted with. */
  state: unknown;
  /** Set by `followState`: the plugin repaints the instance on state changes. */
  follow: boolean;
}

/**
 * The only code that touches the DOM. Mounts compiled views, applies the
 * patches it is given — the ones a component's view diff computed — and owns
 * every event listener it adds. It never diffs and never reads the state:
 * what to change is decided above it, by the components.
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
 * // in the plugin list:
 * createApp({ app, plugins: [store, new DomPlugin()], mount: "#app" });
 * ```
 */
export class DomPlugin implements Plugin<DomEffect, any> {
  name = "dom" as const;

  private readonly doc: Document;
  private readonly instances = new Map<Element, Instance>();
  private readonly listening = new WeakMap<Node, Listening>();
  private readonly ids = new WeakMap<Node, string>();
  private listenerCount = 0;
  private tracked?: WeakMap<
    Node,
    { id: number; createdBy?: EffectOrigin; updatedBy?: EffectOrigin }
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
    if (!node) return;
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
  private ctx: PluginContext<any> | undefined;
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

  constructor(opts: DomPluginOptions = {}) {
    this.doc = opts.document ?? globalThis.document;
  }

  /* -------------------------------------------------------- effect builders */

  /** Builds a `mount` effect: render `view` into `target`. */
  static mount(
    target: string | Element,
    view: View,
    options: { onMounted?: string; followState?: boolean } = {},
  ): DomEffect {
    return {
      plugin: "dom",
      type: "mount",
      target,
      view,
      ...(options.onMounted !== undefined && { onMounted: options.onMounted }),
      ...(options.followState === true && { followState: true }),
    };
  }

  /** Builds an `unmount` effect: remove what is mounted at `target`. */
  static unmount(target: string | Element): DomEffect {
    return { plugin: "dom", type: "unmount", target };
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
          id: n.id === undefined ? undefined : id(n.id),
          events,
          children: vnodes(n.children),
        };
      });
    return patches.map((p): Patch => {
      switch (p.op) {
        case "text":
        case "attr":
        case "rmAttr":
        case "handler":
          return p.op === "handler"
            ? { ...p, id: id(p.id), msg: msg(p.msg) }
            : { ...p, id: id(p.id) };
        case "insert":
          return { ...p, before: id(p.before), nodes: vnodes(p.nodes) };
        case "clear":
          return { ...p, from: id(p.from), to: id(p.to) };
        case "remove":
          return { ...p, from: id(p.from), to: id(p.to) };
        case "move":
          return { ...p, from: id(p.from), to: id(p.to), before: id(p.before) };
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
   * markup stays, the listeners and ids attach to it. `onMounted` is
   * dispatched once it is in the DOM.
   */
  mount(
    target: string | Element,
    view: View,
    options: {
      onMounted?: string;
      ctx?: PluginContext<any>;
      followState?: boolean;
    } = {},
  ): void {
    const ctx = options.ctx ?? this.ctx;
    const container = this.resolve(target);
    if (this.instances.has(container)) this.unmount(container);
    const state = ctx?.getState();
    const nodes = view.render(state);
    const server = DomPlugin.serverRender(container);
    const inst: Instance = {
      container,
      start: server?.start ?? this.doc.createComment(RENDER_START),
      end: server?.end ?? this.doc.createComment(RENDER_END),
      view,
      nodes: new Map(),
      state,
      follow: options.followState === true,
    };
    if (ctx?.signal) {
      const { signal } = ctx;
      const remove = () => {
        if (this.instances.get(container) === inst) this.unmount(container);
      };
      signal.addEventListener("abort", remove, { once: true });
      inst.unbind = () => signal.removeEventListener("abort", remove);
    }
    // A server render in the container (`renderToString`) is hydrated: the
    // markup stays, the listeners and ids are attached to it.
    if (server) {
      try {
        let cursor: Node | null = server.start.nextSibling;
        for (const v of nodes)
          cursor = this.adopt(v, cursor, container, inst, ctx?.trace?.origin);
        if (cursor !== server.end)
          this.mismatch("extra content after the render");
        this.instances.set(container, inst);
        if (options.onMounted) ctx?.dispatch({ id: options.onMounted });
        return;
      } catch (e) {
        if (!(e instanceof Mismatch)) throw e;
        console.warn(
          `pavlus/dom: the server render does not match the view (${(e as Error).message}); rendering afresh`,
        );
        this.removeRange(server.start, server.end, true, inst);
        inst.nodes.clear();
        inst.start = this.doc.createComment(RENDER_START);
        inst.end = this.doc.createComment(RENDER_END);
      }
    }
    container.appendChild(inst.start);
    for (const v of nodes)
      container.appendChild(this.build(v, inst, null, ctx?.trace?.origin));
    container.appendChild(inst.end);
    this.instances.set(container, inst);
    if (options.onMounted) ctx?.dispatch({ id: options.onMounted });
  }

  /** Removes what was mounted into `target`, with all its listeners. */
  unmount(target: string | Element): void {
    const container = this.resolve(target);
    const inst = this.instances.get(container);
    if (!inst) return;
    inst.unbind?.();
    this.removeRange(inst.start, inst.end, true, inst);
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
    this.apply(patches, inst, origin);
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
    let nodes = 0;
    for (const i of this.instances.values()) nodes += i.nodes.size;
    return {
      mounts: this.instances.size,
      nodes,
      listeners: this.listenerCount,
    };
  }

  /* -------------------------------------------------------- plugin surface */

  init(ctx: PluginContext<any>) {
    this.ctx = ctx;
    if (ctx.trace) this.tracked = new WeakMap();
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

  handle(effect: DomEffect, ctx: PluginContext<any>) {
    switch (effect.type) {
      case "mount":
        return this.mount(effect.target, effect.view, {
          onMounted: effect.onMounted,
          ctx,
          followState: effect.followState,
        });
      case "unmount":
        return this.unmount(effect.target);
      case "update":
        return this.update(effect.target, effect.patches, ctx.trace?.origin);
      case "focus":
        return this.focus(effect.target);
      case "blur":
        return this.blur(effect.target);
      case "watch":
        return this.watchEffect(effect, ctx);
      case "wheel":
        return this.wheelEffect(effect, ctx);
      case "drag":
        return this.dragEffect(effect, ctx);
    }
  }

  dispose() {
    for (const c of [...this.instances.keys()]) this.unmount(c);
    this.offDragStart?.();
    this.offDown?.();
    this.resources.dispose();
    this.offPointer?.();
    this.cancelPointer = undefined;
    this.ctx = undefined;
    this.tracked = undefined;
  }

  /**
   * Repaints the mounts that asked for it (`followState`): a view that has
   * no component painting it — the root of an app whose component sets
   * `updateDomOnStateChange`, typically a direct view without a `diff`.
   * The patches come from the view's own `diff` of what it was last painted
   * with against the new state, addressed to the mount's own nodes.
   */
  onState(next: unknown, ctx?: PluginContext): void {
    for (const inst of [...this.instances.values()]) {
      if (!inst.follow) continue;
      if (typeof inst.view.diff !== "function") continue; // a direct view
      this.apply(inst.view.diff(inst.state, next), inst, ctx?.trace?.origin);
      inst.state = next;
    }
  }

  /* --------------------------------------------------------------- sensors */

  /** Replies the size of an element now and each time it changes. */
  private watchEffect(
    effect: Extract<DomEffect, { type: "watch" }>,
    ctx: PluginContext<any>,
  ): void {
    // one watcher per selector: asking again replaces it
    this.resources.remove(ctx, "watch:" + effect.selector);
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
      ctx.dispatch(
        { id: effect.onSuccess, payload: size },
        ctx.trace && {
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
    this.resources.set(ctx, "watch:" + effect.selector, () => {
      win.removeEventListener("resize", tell);
      ro?.disconnect();
    });
  }

  /** The wheel (and a two-finger pinch) over an element, as messages. */
  private wheelEffect(
    effect: Extract<DomEffect, { type: "wheel" }>,
    ctx: PluginContext<any>,
  ): void {
    this.resources.remove(ctx, "wheel");
    const doc = this.doc;
    if (!doc) return;
    const fn = (e: Event): void => {
      const w = e as WheelEvent;
      const el = (w.target as Element | null)?.closest?.(effect.selector);
      if (!el) return;
      // the page does not scroll (or zoom) for a wheel over the element
      w.preventDefault();
      const r = el.getBoundingClientRect();
      ctx.dispatch(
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
        ctx.trace && {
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
        ctx.dispatch(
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
          ctx.trace && {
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
    this.resources.set(ctx, "wheel", () => {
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
    ctx: PluginContext<any>,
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
      ctx.dispatch(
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
        ctx.trace && {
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
      ctx.signal?.removeEventListener("abort", clear);
      if (this.offPointer === clear) {
        this.offPointer = undefined;
        this.cancelPointer = undefined;
      }
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", stop);
      win.removeEventListener("pointercancel", stop);
    };
    this.offPointer = clear;
    ctx.signal?.addEventListener("abort", clear, { once: true });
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
    const fn: EventListener = (ev) => {
      const m = l!.msgs.get(event)!;
      if (m.prevent) ev.preventDefault();
      if (m.stop) ev.stopPropagation();
      this.ctx?.dispatch(
        {
          id: m.id,
          payload: m.payload,
          event: DomPlugin.snapshot(ev),
        },
        this.ctx.trace && {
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
    el.addEventListener(event, fn);
    this.listenerCount++;
  }

  private register(
    v: VNode,
    node: Node,
    inst: Instance,
    origin?: EffectOrigin,
  ): void {
    this.tracked?.set(node, { id: ++this.serial, createdBy: origin });
    if (v.id !== undefined) {
      inst.nodes.set(v.id, node);
      this.ids.set(node, v.id);
    }
  }

  private build(
    v: VNode,
    inst: Instance,
    ns: string | null,
    origin?: EffectOrigin,
  ): Node {
    let node: Node;
    if (v.t === "text") node = this.doc.createTextNode(v.text);
    else if (v.t === "marker") node = this.doc.createComment("");
    else {
      const el = DomPlugin.create(this.doc, v.tag, ns);
      const childNs = DomPlugin.childNs(v.tag, ns);
      for (const [k, val] of Object.entries(v.attrs))
        DomPlugin.writeAttr(el, k, val);
      for (const [ev, msg] of Object.entries(v.events))
        this.setHandler(el, ev, msg, origin);
      for (const c of v.children)
        el.appendChild(this.build(c, inst, childNs, origin));
      node = el;
    }
    this.register(v, node, inst, origin);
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
   * Hydration: adopts the DOM `node` for `v` (listeners, ids; the markup is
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
    inst: Instance,
    origin?: EffectOrigin,
  ): Node | null {
    let adopted: Node;
    if (v.t === "text") {
      if (v.text === "") {
        adopted = parent.insertBefore(this.doc.createTextNode(""), node);
        this.register(v, adopted, inst, origin);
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
      for (const [ev, msg] of Object.entries(v.events))
        this.setHandler(el, ev, msg, origin);
      let child: Node | null = el.firstChild;
      for (const cv of v.children)
        child = this.adopt(cv, child, el, inst, origin);
      if (child && v.children.length === 0 && this.slotRender(el, child))
        child = null;
      if (child) this.mismatch(`extra content in <${v.tag}>`);
      adopted = el;
    }
    this.register(v, adopted, inst, origin);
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

  /** Detaches listeners and forgets ids for a node and everything below it. */
  private disposeTree(node: Node, inst: Instance): void {
    this.tracked?.delete(node);
    const l = this.listening.get(node);
    if (l) {
      for (const [ev, fn] of l.fns) {
        node.removeEventListener(ev, fn);
        this.listenerCount--;
      }
      this.listening.delete(node);
    }
    const id = this.ids.get(node);
    if (id !== undefined) {
      inst.nodes.delete(id);
      this.ids.delete(node);
    }
    node.childNodes.forEach((c) => this.disposeTree(c, inst));
  }

  private removeRange(
    from: Node,
    to: Node,
    inclusive: boolean,
    inst: Instance,
  ): void {
    let n: Node | null = inclusive ? from : from.nextSibling;
    const stop = inclusive ? to.nextSibling : to;
    while (n && n !== stop) {
      const next: Node | null = n.nextSibling;
      this.disposeTree(n, inst);
      n.parentNode?.removeChild(n);
      n = next;
    }
  }

  private get(inst: Instance, id: string): Node {
    const n = inst.nodes.get(id);
    if (!n) throw new Error(`pavlus/dom: unknown node id "${id}"`);
    return n;
  }

  /** Applies patches a component computed, to the mount they belong to. */
  private apply(patches: Patch[], inst: Instance, origin?: EffectOrigin): void {
    for (const p of patches) {
      if (this.tracked) {
        const node = this.get(
          inst,
          "id" in p ? p.id : "from" in p ? p.from : p.before,
        );
        const changed =
          "id" in p && node.nodeType === 1 ? node : node.parentNode;
        const record = changed && this.tracked.get(changed);
        if (record) record.updatedBy = origin;
      }
      switch (p.op) {
        case "text":
          this.get(inst, p.id).textContent = p.text;
          break;
        case "attr":
          DomPlugin.writeAttr(this.get(inst, p.id) as Element, p.name, p.value);
          break;
        case "rmAttr":
          DomPlugin.writeAttr(this.get(inst, p.id) as Element, p.name, null);
          break;
        case "handler":
          this.setHandler(
            this.get(inst, p.id) as Element,
            p.event,
            p.msg,
            origin,
          );
          break;
        case "insert": {
          const ref = this.get(inst, p.before);
          const parent = ref.parentNode!;
          // the DOM parent knows the namespace (an insert into a live <svg>
          // must create SVG elements, whatever the patch says)
          const ns =
            parent.nodeType === 1
              ? (parent as Element).namespaceURI
              : undefined;
          for (const v of p.nodes)
            parent.insertBefore(this.build(v, inst, ns ?? null, origin), ref);
          break;
        }
        case "clear":
          this.removeRange(
            this.get(inst, p.from),
            this.get(inst, p.to),
            false,
            inst,
          );
          break;
        case "remove":
          this.removeRange(
            this.get(inst, p.from),
            this.get(inst, p.to),
            true,
            inst,
          );
          break;
        case "move": {
          const from = this.get(inst, p.from);
          const to = this.get(inst, p.to);
          const ref = this.get(inst, p.before);
          const parent = ref.parentNode!;
          const range: Node[] = [];
          for (let n: Node | null = from; n; n = n.nextSibling) {
            range.push(n);
            if (n === to) break;
          }
          for (const n of range) parent.insertBefore(n, ref);
          break;
        }
      }
    }
  }
}

class Mismatch extends Error {}
