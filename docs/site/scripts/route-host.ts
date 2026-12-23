import { forwardDispatch } from "@pavlus/devtools/dispatch";
import type { InputDispatch } from "@pavlus/devtools";
import {
  createRouterPlugin,
  type Location,
} from "@pavlus/client/plugins/router";

const marker = "/guide/routing";
const path = location.pathname;
const mount = path.match(/^(.*?)\/guide\/routing(?:\/|$)/);
const staticPage =
  !mount && (location.protocol === "file:" || !path.endsWith("/docs/routing"));
const docs = mount ? mount[1] : path.slice(0, path.lastIndexOf("/"));
export const prefix = (staticPage ? "/docs" : docs) + marker;
export const initial = "/books/garden";

// Only the part below the lesson is editable. Parse before adding history
// so a bad escape or a path that walks above the lesson can be corrected.
export function withinLesson(input: string) {
  const part = input.trim() || "/";
  const suffix = part.startsWith("/") ? part : "/" + part;
  if (
    suffix.startsWith("//") ||
    suffix.includes("\\") ||
    /^[a-z]+:/i.test(part)
  )
    throw new Error("Enter a path such as /books/time.");
  const url = new URL(prefix + suffix, location.href);
  if (!url.pathname.startsWith(prefix + "/"))
    throw new Error("Keep the path inside the guide.");
  try {
    decodeURIComponent(url.pathname);
  } catch {
    throw new Error("Use valid URL encoding in the path.");
  }
  return url.pathname.slice(prefix.length) + url.search + url.hash;
}

export function startLocation() {
  // Keep the documentation links relative to docs/, even on a deep link.
  if (!staticPage) {
    const base = document.createElement("base");
    base.href = new URL(docs + "/", location.href).href;
    document.head.prepend(base);
  }

  // The static host forwards deep links through the routing page with their
  // suffix in the fragment. Replace that intermediate history entry.
  const input = mount
    ? path.slice(prefix.length) + location.search + location.hash
    : location.hash.slice(1) || initial;
  let suffix: string;
  try {
    suffix = withinLesson(input);
  } catch {
    suffix = initial;
  }
  const dest = staticPage ? "#" + suffix : prefix + suffix;
  const router = createRouterPlugin();
  if (new URL(dest, location.href).href !== location.href)
    router.init = (ctx) =>
      router.handle(
        { plugin: "router", type: "navigate", url: dest, replace: true },
        ctx,
      );
  if (!staticPage) return router;
  // A file opened from disk cannot change its pathname. Use the fragment
  // as the transport for this same route and preserve Back and Forward.
  const offline: typeof router = {
    ...router,
    handle(effect, ctx: InputDispatch) {
      if (effect.type === "navigate") {
        return router.handle(
          { ...effect, url: "#" + (effect.url.slice(prefix.length) || "/") },
          ctx,
        );
      }
      if (effect.type !== "listen") return router.handle(effect, ctx);
      router.handle(effect, forwardDispatch(ctx, (message, input) => {
          const { hash } = message.payload as Location;
          let suffix: string;
          try {
            suffix = withinLesson(hash.slice(1));
          } catch {
            suffix = initial;
          }
          const url = new URL(prefix + suffix, location.href);
          ctx({
            ...message,
            payload: { path: url.pathname, search: url.search, hash: url.hash },
          }, input);
      }));
    },
  };
  return offline;
}
