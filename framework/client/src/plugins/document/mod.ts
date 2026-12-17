import { scopedResources } from "../scoped.ts";
import type { Effect, Plugin } from "../../core/types.ts";
import { takeMessage } from "./take.ts";

/**
 * Things the document itself does for a page: the clipboard, opening a URL,
 * the keyboard shortcuts (the message events carry no modifiers), the media
 * queries, the full screen — and the prefix the page answers to, when it is
 * embedded in an app (see {@link takeMessage}).
 */

export type DocumentEffect = Effect & { plugin: "document" } & (
    | { type: "copy"; text: string; onSuccess?: string; onError?: string }
    | { type: "open"; url: string }
    | { type: "keys"; onMessage: string; root?: string; keys?: string[] }
    | { type: "unkeys" }
    | { type: "prefix"; name: string; onSuccess: string }
    | { type: "media"; query: string; onSuccess: string }
    | { type: "fullscreen"; selector: string; onSuccess: string }
  );

type Of<T extends DocumentEffect["type"]> = Extract<
  DocumentEffect,
  { type: T }
>;

/** Builders for document effects. */
export interface DocumentEffector {
  /** Writes the text to the clipboard; replies to `onSuccess` / `onError`. */
  copy(text: string, onSuccess?: string, onError?: string): Of<"copy">;
  /** Opens an `http(s)` URL in a new tab (`noopener`). */
  open(url: string): Of<"open">;
  /**
   * Starts sending `{ key, ctrl, shift }` for the keys outside text fields to
   * `onMessage`. Only while an element matching `root` (default `.vb`, the Visual
   * Builder) is on the page; `keys` lists the wanted keys (default: Delete, the
   * arrows, Escape and Ctrl+Z / Y / D). Space and Enter are left to a focused
   * button or link.
   */
  keys(
    onMessage: string,
    opts?: { root?: string; keys?: string[] },
  ): Of<"keys">;
  /** Stops listening for the shortcuts. */
  unkeys(): Of<"unkeys">;
  /** Replies the prefix that messages of the asking component carry (`name` is the reply id without it). */
  prefix(name: string): Of<"prefix">;
  /** Replies `{ matches }` for a media query (`(prefers-reduced-motion: reduce)`). */
  media(query: string, onSuccess: string): Of<"media">;
  /**
   * Toggles the full screen for the element that matches `selector` (and the page
   * where the browser has no such thing). Replies `{ on }` each time it changes.
   */
  fullscreen(selector: string, onSuccess: string): Of<"fullscreen">;
}

export const documentEffector: DocumentEffector = {
  copy: (text, onSuccess, onError) => ({
    plugin: "document",
    type: "copy",
    text,
    onSuccess,
    onError,
  }),
  open: (url) => ({ plugin: "document", type: "open", url }),
  keys: (onMessage, opts = {}) => ({
    plugin: "document",
    type: "keys",
    onMessage,
    ...opts,
  }),
  unkeys: () => ({ plugin: "document", type: "unkeys" }),
  prefix: (name) => ({
    plugin: "document",
    type: "prefix",
    name,
    onSuccess: name,
  }),
  media: (query, onSuccess) => ({
    plugin: "document",
    type: "media",
    query,
    onSuccess,
  }),
  fullscreen: (selector, onSuccess) => ({
    plugin: "document",
    type: "fullscreen",
    selector,
    onSuccess,
  }),
};

/** What the `keys` effect sends: a key outside a text field, with its modifiers. */
export interface KeyPayload {
  key: string;
  ctrl: boolean;
  shift: boolean;
}

const DEFAULT_KEYS = [
  "Delete",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Escape",
];

const nativeTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el?.tagName && /^(BUTTON|A|SUMMARY)$/i.test(el.tagName);
};

const textTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ||
    el.isContentEditable === true
  );
};

export interface DocumentOptions {
  /** Defaults to the global `document`. */
  document?: Document;
}

export function createDocumentPlugin(
  opts: DocumentOptions = {},
): Plugin<DocumentEffect, unknown> {
  const doc =
    opts.document ?? (typeof document === "undefined" ? undefined : document);
  const listeners = scopedResources<() => void>((off) => off());
  /** the page itself is the full screen (where the browser has no API for it) */
  let pseudoFull = false;
  return {
    name: "document",
    handle(effect, ctx) {
      switch (effect.type) {
        case "copy": {
          const ok = (): void => {
            if (effect.onSuccess) ctx.dispatch({ id: effect.onSuccess });
          };
          const fail = (): void => {
            if (effect.onError) ctx.dispatch({ id: effect.onError });
          };
          const nav = typeof navigator === "undefined" ? undefined : navigator;
          if (nav?.clipboard?.writeText)
            nav.clipboard.writeText(effect.text).then(ok, fail);
          else fail();
          return;
        }
        case "open":
          if (/^https?:\/\//i.test(effect.url) && typeof window !== "undefined")
            window.open(effect.url, "_blank", "noopener");
          return;
        case "prefix": {
          // the effect id arrives prefixed with the place of the asking
          // component in the app: taking the parent message apart is the reply
          const taken = takeMessage({ id: effect.onSuccess }, effect.name);
          ctx.dispatch({
            id: effect.onSuccess,
            payload: taken?.prefix ?? "",
          });
          return;
        }
        case "keys": {
          listeners.remove(ctx, "keys");
          if (!doc) return;
          const root = effect.root ?? ".vb";
          const keys = effect.keys ?? DEFAULT_KEYS;
          const fn = (e: Event): void => {
            const k = e as KeyboardEvent;
            if (textTarget(k.target) || !doc.querySelector(root)) return;
            const ctrl = Boolean(k.ctrlKey || k.metaKey);
            const key = k.key.length === 1 ? k.key.toLowerCase() : k.key;
            // a focused button or link keeps its own Space and Enter
            if ((key === " " || key === "Enter") && nativeTarget(k.target))
              return;
            const wanted =
              keys.includes(key) || (ctrl && ["z", "y", "d"].includes(key));
            if (!wanted) return;
            if (ctrl || key.startsWith("Arrow") || key === " ")
              k.preventDefault();
            ctx.dispatch({
              id: effect.onMessage,
              payload: {
                key,
                ctrl,
                shift: Boolean(k.shiftKey),
              } satisfies KeyPayload,
            });
          };
          doc.addEventListener("keydown", fn);
          listeners.set(ctx, "keys", () =>
            doc.removeEventListener("keydown", fn),
          );
          return;
        }
        case "unkeys":
          listeners.remove(ctx, "keys");
          return;
        case "media": {
          let matches = false;
          try {
            matches =
              typeof window !== "undefined" &&
              typeof window.matchMedia === "function" &&
              window.matchMedia(effect.query).matches;
          } catch {
            matches = false;
          }
          ctx.dispatch({ id: effect.onSuccess, payload: { matches } });
          return;
        }
        case "fullscreen": {
          const el = doc?.querySelector(effect.selector) as HTMLElement | null;
          if (!el || !doc) return;
          const tell = (on: boolean): void =>
            ctx.dispatch({ id: effect.onSuccess, payload: { on } });
          if (!listeners.get(ctx, "fullscreen")) {
            const fn = (): void => {
              if (!pseudoFull) tell(doc.fullscreenElement !== null);
            };
            doc.addEventListener("fullscreenchange", fn);
            listeners.set(ctx, "fullscreen", () =>
              doc.removeEventListener("fullscreenchange", fn),
            );
          }
          if (doc.fullscreenElement) {
            void doc.exitFullscreen().catch(() => undefined);
            return;
          }
          if (pseudoFull) {
            pseudoFull = false;
            tell(false);
            return;
          }
          if (typeof el.requestFullscreen === "function") {
            el.requestFullscreen().catch(() => {
              pseudoFull = true;
              tell(true);
            });
          } else {
            pseudoFull = true;
            tell(true);
          }
          return;
        }
      }
    },
    dispose() {
      listeners.dispose();
    },
  };
}
