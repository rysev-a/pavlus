import { createApp, type StepListener } from "@pavlus/devtools";
import { type Effect, type Plugin } from "@pavlus/core";
import {
  createWsPlugin,
  type WsPluginOptions,
  wsEffector as ws,
} from "../plugins/ws/mod.ts";
import { applyBlock, type Block } from "./patch.ts";

export type LiveFrame = {
  blocks: Block[];
  title?: string;
  url?: string;
  replace?: boolean;
  scroll?: boolean;
  plugins?: string[];
  notice?: string;
  ack?: number;
  reset?: boolean;
  ready?: boolean;
  resume?: string;
};
/** Optional observer supplied by the development entry point. */
export interface LiveObserver {
  onStep: StepListener;
  socket: WsPluginOptions;
  applied(frame: LiveFrame, block: Block): void;
  paint(frame: LiveFrame, effect: Effect): void;
}
type Loader = () => Promise<{ default: () => Plugin }>;
const path = () => location.pathname + location.search;
const fields = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form));

/** Browser half of a live page. Only the server knows the application.
 * Capabilities are named in the document build, never imported from wire URLs. */
export function startLive(
  loaders: Record<string, Loader> = {
    gallery: () => import("./gallery.ts"),
    thread: () => import("./thread.ts"),
    upload: () => import("./upload.ts"),
    player: () => import("./player.ts"),
  },
  endpoint = "/live",
  observer?: LiveObserver,
) {
  const root = document.documentElement;
  const abort = new AbortController();
  const signal = abort.signal;
  let retry = 250,
    timer: number | undefined,
    toast: number | undefined;
  let ready = false,
    serial = 0;
  let version = root.dataset.version;
  let resume: string | undefined;
  const forms = new Map<number, { form: HTMLFormElement; data: string }>();
  const loaded = new Map<string, ReturnType<Loader>>();
  const installed = new Map<string, () => void>();
  let active: string[] = [];
  const wsUrl = new URL(endpoint, location.href);
  wsUrl.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  function notify(text: string) {
    const el = document.getElementById("notice");
    if (!el) return;
    el.textContent = text;
    clearTimeout(toast);
    toast = window.setTimeout(() => {
      el.textContent = "";
    }, 3500);
  }
  function apply(frame: LiveFrame) {
    if (frame.ack) {
      const sent = forms.get(frame.ack);
      if (sent) {
        sent.form.removeAttribute("aria-busy");
        if (frame.reset && JSON.stringify(fields(sent.form)) === sent.data)
          sent.form.reset();
        forms.delete(frame.ack);
      }
    }
    for (const block of frame.blocks) {
      applyBlock(block);
      observer?.applied(frame, block);
    }
    if (frame.resume) resume = frame.resume;
    if (frame.title) document.title = frame.title;
    if (frame.url && path() !== frame.url) {
      if (frame.replace) history.replaceState(null, "", frame.url);
      else history.pushState(null, "", frame.url);
    }
    if (frame.scroll) window.scrollTo(0, 0);
    if (frame.notice) notify(frame.notice);
    if (frame.ready) {
      ready = true;
      retry = 250;
      root.dataset.live = "online";
      version = undefined;
    }
    if (frame.plugins) {
      active = [...frame.plugins];
      const visit = active;
      for (const [name, remove] of installed) {
        if (active.includes(name)) continue;
        installed.delete(name);
        remove();
      }
      for (const name of active) {
        if (!Object.hasOwn(loaders, name)) continue;
        if (!loaded.has(name)) loaded.set(name, loaders[name]());
        const pending = loaded.get(name)!;
        pending
          .then((m) => {
            if (signal.aborted || visit !== active) return;
            if (!installed.has(name))
              installed.set(name, app.use(name, m.default()));
            const paint = { plugin: name, type: "paint" };
            observer?.paint(frame, paint);
            app.perform(paint);
          })
          .catch(() => {
            if (loaded.get(name) === pending) loaded.delete(name);
            if (!signal.aborted && visit === active)
              notify("Could not load this feature. Try again.");
          });
      }
    }
  }
  const socket = createWsPlugin(observer?.socket);
  const app = createApp({
    onStep: observer?.onStep,
    plugins: {
      ws: socket,
      live: {
        handle(e) {
          if (e.type === "frame") {
            try {
              apply(e.frame as LiveFrame);
            } catch (error) {
              console.error(error);
              version = resume = undefined;
              app.perform(ws.close("live"));
            }
          } else {
            active = [];
            for (const remove of installed.values()) remove();
            installed.clear();
            ready = false;
            root.dataset.live = "offline";
            if (forms.size)
              notify("Connection lost. Check your changes before retrying.");
            for (const { form } of forms.values())
              form.removeAttribute("aria-busy");
            forms.clear();
            timer = window.setTimeout(
              () => app.dispatch({ id: "connect" }),
              retry,
            );
            retry = Math.min(5000, retry * 2);
          }
        },
      } satisfies Plugin,
    },
    app(msg) {
      if (signal.aborted) return [];
      switch (msg.id) {
        case "connect":
          return [
            ws.connect({
              id: "live",
              url: wsUrl.href,
              onOpen: "open",
              onMessage: "receive",
              onClose: "closed",
            }),
          ];
        case "open":
          return [
            ws.send("live", { id: "join", url: path(), version, resume }),
          ];
        case "send":
          return [ws.send("live", msg.payload)];
        case "receive":
          return [{ plugin: "live", type: "frame", frame: msg.payload }];
        case "closed":
          return [{ plugin: "live", type: "disconnect" }];
        default:
          return [];
      }
    },
  });
  function emit(data: object) {
    if (!ready) {
      notify("Reconnecting. Please try again.");
      return;
    }
    // Invalidate pending imports immediately, even before the next server frame.
    if ("id" in data && data.id === "navigate") active = [];
    app.dispatch({ id: "send", payload: data });
  }
  document.addEventListener(
    "click",
    (ev) => {
      if (
        ev.defaultPrevented ||
        ev.button !== 0 ||
        ev.metaKey ||
        ev.altKey ||
        ev.shiftKey ||
        ev.ctrlKey ||
        !(ev.target instanceof Element)
      )
        return;
      const el = ev.target.closest<HTMLElement>("[data-pv-click],a[href]");
      if (!el) return;
      if (el.dataset.pvClick) {
        ev.preventDefault();
        const [event, key] = JSON.parse(el.dataset.pvClick);
        emit({ id: "event", event, key });
      } else if (
        ready &&
        el instanceof HTMLAnchorElement &&
        el.origin === location.origin &&
        !el.target &&
        !el.hash &&
        !el.hasAttribute("download")
      ) {
        ev.preventDefault();
        emit({ id: "navigate", url: el.pathname + el.search });
      }
    },
    { signal },
  );
  document.addEventListener(
    "submit",
    (ev) => {
      const form = ev.target;
      if (!(form instanceof HTMLFormElement) || !form.dataset.pvSubmit) return;
      ev.preventDefault();
      if (form.hasAttribute("aria-busy")) return;
      const [event, key] = JSON.parse(form.dataset.pvSubmit);
      const values = fields(form),
        seq = ++serial;
      if (ready) {
        form.setAttribute("aria-busy", "true");
        forms.set(seq, { form, data: JSON.stringify(values) });
      }
      emit({ id: "event", event, key, values, seq });
    },
    { signal },
  );
  window.addEventListener(
    "popstate",
    () => {
      if (ready) emit({ id: "navigate", url: path(), pop: true });
      else location.reload();
    },
    { signal },
  );
  window.addEventListener(
    "pageshow",
    (e) => {
      if (e.persisted) location.reload();
    },
    { signal },
  );
  app.dispatch({ id: "connect" });
  return Object.assign(app, {
    dispose() {
      if (signal.aborted) return;
      abort.abort();
      clearTimeout(timer);
      clearTimeout(toast);
      for (const remove of installed.values()) remove();
      installed.clear();
      socket.dispose?.();
    },
  });
}
