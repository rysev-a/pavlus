import type { Plugin } from "@pavlus/core";
// Native controls own volume, seeking and pause. Ask the page for the
// next item through its ordinary server-bound control when a track ends.
export default function player(): Plugin {
  const ctrl = new AbortController();
  return {
    name: "player",
    init() {
      document.addEventListener(
        "ended",
        (e) => {
          if (
            e.target instanceof HTMLMediaElement &&
            e.target.matches("[data-advance]")
          )
            e.target.parentElement?.parentElement
              ?.querySelector<HTMLElement>("[data-skip]")
              ?.click();
        },
        { capture: true, signal: ctrl.signal },
      );
    },
    handle() {},
    dispose() {
      ctrl.abort();
    },
  };
}
