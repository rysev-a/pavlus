export default function router() {
  const online = () => document.documentElement.dataset.status === "live";
  return {
    name: "router",
    init({ root, signal, send }) {
      document.addEventListener(
        "click",
        (e) => {
          for (const menu of root.querySelectorAll("details[open]"))
            if (!menu.contains(e.target)) menu.open = false;
          if (
            !online() ||
            e.defaultPrevented ||
            e.metaKey ||
            e.shiftKey ||
            e.altKey ||
            e.ctrlKey ||
            e.button !== 0
          )
            return;
          const el = e.target.closest("a[href]");
          if (
            !el ||
            !root.contains(el) ||
            el.target ||
            el.hash ||
            el.hasAttribute("download") ||
            el.origin !== location.origin ||
            el.closest("[data-pv-document]")
          )
            return;
          e.preventDefault();
          send({ id: "navigate", url: el.pathname + el.search });
        },
        { signal },
      );
      root.addEventListener(
        "submit",
        (e) => {
          const form = e.target;
          if (
            !online() ||
            e.defaultPrevented ||
            form.method !== "get" ||
            form.target ||
            form.closest("[data-pv-document]")
          )
            return;
          const action = new URL(form.action);
          if (action.origin !== location.origin) return;
          e.preventDefault();
          send({
            id: "navigate",
            url: action.pathname + "?" + new URLSearchParams(new FormData(form)),
          });
        },
        { signal },
      );
      window.addEventListener(
        "popstate",
        () =>
          online()
            ? send({ id: "navigate", url: location.pathname + location.search, pop: true })
            : location.reload(),
        { signal },
      );
    },
    paint(prev, next, frame) {
      document.title = next.title;
      if (next.url === prev.url) return;
      if (frame.push) history.pushState({}, "", next.url);
      document.querySelector("script[type='application/ld+json']")?.remove();
      document
        .querySelector("link[rel=canonical]")
        ?.setAttribute("href", new URL(next.url, location.origin).pathname);
      document
        .querySelector("meta[name=description]")
        ?.setAttribute("content", next.description || "");
      window.scrollTo(0, 0);
      document.querySelectorAll("details[open]").forEach((d) => (d.open = false));
      document.querySelectorAll("form[data-pv-submit]").forEach((f) => f.reset());
    },
  };
}
