import { debugInfo } from "@pavlus/devtools/dispatch";
import type { InputDispatch } from "@pavlus/devtools";
import { scopedResources } from "../scoped.ts";
import type { Plugin } from "../../core/types.ts";

export type RouterEffect =
  /** Starts reporting the location. Replies immediately and on every change. */
  | { plugin: "router"; type: "listen"; onChange: string }
  /**
   * Inside a routed child, `url` is relative to the child's base unless
   * `absolute` is set (see docs/routing.md).
   */
  | {
      plugin: "router";
      type: "navigate";
      url: string;
      replace?: boolean;
      absolute?: boolean;
    }
  | { plugin: "router"; type: "back" }
  | { plugin: "router"; type: "forward" };

export interface Location {
  path: string;
  search: string;
  hash: string;
}

/** Locations equal by value (a report carries fresh objects every time). */
const sameLocation = (a: Location, b: Location): boolean =>
  a.path === b.path && a.search === b.search && a.hash === b.hash;

export interface RouterOptions {
  /** Use browser document navigation for server-rendered, same-origin pages.
   * The default uses pushState and keeps the current application mounted. */
  navigation?: "history" | "document";
  /** Defaults to the global `window`. */
  window?: Window;
}

/** URL routing on top of the History API. */
export function createRouterPlugin(
  opts: RouterOptions = {},
): Plugin<RouterEffect> {
  const win = opts.window ?? globalThis.window;
  const listeners = scopedResources<() => void>((off) => off());

  const where = (): Location => ({
    path: win.location.pathname,
    search: win.location.search,
    hash: win.location.hash,
  });

  return {
    handle(effect, dispatch: InputDispatch) {
      switch (effect.type) {
        case "listen": {
          listeners.remove(dispatch, "popstate");
          let last: Location | undefined;
          // A navigation to the very location we are on (the logo while at
          // "/") reports nothing: the route the state holds is already the
          // truth, so there is no write, no paint and no enter/leave to do.
          const report = () => {
            const at = where();
            if (last !== undefined && sameLocation(last, at)) return;
            const first = last === undefined;
            last = at;
            dispatch(
              { id: effect.onChange, payload: at },
              debugInfo(dispatch)?.trace && {
                type: first ? "location" : "popstate",
                subscription: first ? undefined : true,
              },
            );
          };
          win.addEventListener("popstate", report);
          listeners.set(dispatch, "popstate", () =>
            win.removeEventListener("popstate", report),
          );
          return report();
        }
        case "navigate":
          if (opts.navigation === "document") {
            const url = new URL(effect.url, win.location.href);
            if (
              url.origin !== win.location.origin ||
              url.protocol !== win.location.protocol ||
              !["http:", "https:", "file:"].includes(url.protocol)
            )
              throw new Error(
                "Document navigation must stay on the same origin",
              );
            if (effect.replace) win.location.replace(url.href);
            else win.location.assign(url.href);
            return;
          }
          if (effect.replace) win.history.replaceState(null, "", effect.url);
          else win.history.pushState(null, "", effect.url);
          // pushState fires no event: report it ourselves
          return win.dispatchEvent(new PopStateEvent("popstate"));
        case "back":
          return win.history.back();
        case "forward":
          return win.history.forward();
      }
    },
    dispose() {
      listeners.dispose();
    },
  };
}

export type { RouterEffector } from "./helpers.ts";
export { routerEffector } from "./helpers.ts";
