import { documentLink, documentPath } from "./paths.ts";
import { createApp, type Plugin } from "@pavlus/core";
import { createRouterPlugin } from "@pavlus/client/plugins/router";
import { siteApp } from "./site-app.ts";
import { setupOutline } from "./outline.ts";
import { observeLabels } from "./observe-labels.ts";

const pageEvents = new AbortController();
const navigation: Plugin = {
  init(dispatch) {
    const signal = pageEvents.signal;
    // The site script runs directly after the header, before the sidebar exists.
    if (document.querySelector(".outline-toggle"))
      document.addEventListener(
        "DOMContentLoaded",
        () => setupOutline(signal),
        {
          once: true,
          signal,
        },
      );
    const { page, root } = document.body.dataset;
    if (page && root) {
      // A lesson can replace its own links after the initial server render.
      const resolve = (el: Element) => {
        const href = el.getAttribute("href");
        if (!href || !el.matches("a")) return;
        const path = documentLink(href, page, root);
        if (href !== path) el.setAttribute("href", path);
      };
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "attributes") resolve(record.target as Element);
          for (const node of record.addedNodes)
            if (node instanceof Element) {
              resolve(node);
              node.querySelectorAll("a[href]").forEach(resolve);
            }
        }
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributeFilter: ["href"],
      });
      signal?.addEventListener("abort", () => observer.disconnect(), {
        once: true,
      });
    }
    const strip = document.querySelector<HTMLElement>(
      "header.site .section-links",
    );
    document.addEventListener(
      "click",
      (event) => {
        const el = event.target;
        if (!(el instanceof Element)) return;
        const anchor = el.closest("a[href]");
        if (!(anchor instanceof HTMLAnchorElement)) return;
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          anchor.hasAttribute("download") ||
          (anchor.target && anchor.target !== "_self")
        )
          return;
        const url = new URL(anchor.href);
        if (
          url.origin !== location.origin ||
          url.protocol !== location.protocol ||
          !["http:", "https:", "file:"].includes(url.protocol)
        )
          return;
        event.preventDefault();
        if (anchor.matches('.locale-picker [aria-current="page"]')) return;
        dispatch({ id: "link", payload: url.href });
      },
      { signal },
    );
    if (!strip) return;
    const size = new ResizeObserver(() => dispatch({ id: "resize" }));
    size.observe(strip);
    signal?.addEventListener("abort", () => size.disconnect(), { once: true });
    strip.addEventListener("scroll", () => dispatch({ id: "scroll" }), {
      signal,
    });
    window.addEventListener("resize", () => dispatch({ id: "resize" }), {
      signal,
    });
  },
  handle(effect) {
    if (effect.type === "sync") {
      for (const a of document.querySelectorAll<HTMLAnchorElement>(
        ".locale-picker a",
      )) {
        if (effect.lesson)
          a.pathname =
            a.pathname.slice(0, a.pathname.indexOf("/docs/") + 6) +
            String(effect.lesson);
        a.search = String(effect.search);
        a.hash = String(effect.hash);
      }
      return;
    }
    const strip = document.querySelector<HTMLElement>(
      "header.site .section-links",
    );
    if (!strip) return;
    if (effect.type === "center" && strip.scrollWidth > strip.clientWidth) {
      const link = strip
        .querySelector('[aria-current="page"]')
        ?.getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      if (link && (link.left < bounds.left || link.right > bounds.right))
        strip.scrollLeft +=
          link.left - bounds.left + (link.width - bounds.width) / 2;
    }
    strip.classList.toggle("more-left", strip.scrollLeft > 1);
    strip.classList.toggle(
      "more-right",
      strip.scrollWidth - strip.clientWidth > strip.scrollLeft + 1,
    );
  },
};

const labels: Plugin = {
  handle(effect) {
    if (effect.type === "observe") observeLabels(pageEvents.signal);
  },
};

// Directory hosts append a slash. Keep the clean route and its query and hash.
const { page, root } = document.body.dataset;
const canonical =
  page && root && page !== "index.html" ? root + documentPath(page) : undefined;
const trailingSlash = canonical && location.pathname === canonical + "/";
const router = createRouterPlugin({ navigation: "document" });
const address = createRouterPlugin();
createApp({
  init: {
    id: "start",
    payload: trailingSlash
      ? canonical + location.search + location.hash
      : undefined,
  },
  app: siteApp,
  plugins: {
    router,
    address,
    navigation,
    labels,
  },
});
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    pageEvents.abort();
    router.dispose?.();
    address.dispose?.();
  });
