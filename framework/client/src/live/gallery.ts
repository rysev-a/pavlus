import type { Plugin } from "@pavlus/core";
// Optional keyboard and zoom behavior for any server-rendered lightbox.
export default function gallery(): Plugin {
  const controller = new AbortController();
  const { signal } = controller;
  return {
    name: "gallery",
    init() {
      document.addEventListener(
        "keydown",
        (ev) => {
          const action = (
            {
              ArrowLeft: "previous",
              ArrowRight: "next",
              Escape: "close",
            } as Record<string, string>
          )[ev.key];
          if (action)
            document
              .querySelector<HTMLElement>(
                `[data-gallery] [data-control="${action}"]`,
              )
              ?.click();
        },
        { signal },
      );
      document.addEventListener(
        "click",
        (ev) => {
          if (
            ev.target instanceof Element &&
            ev.target.matches("[data-gallery] img[data-zoom]")
          )
            ev.target.classList.toggle("zoomed");
        },
        { signal },
      );
    },
    handle() {
      document
        .querySelector<HTMLElement>("[data-gallery] [data-control=close]")
        ?.focus({ preventScroll: true });
    },
    dispose: () => controller.abort(),
  };
}
