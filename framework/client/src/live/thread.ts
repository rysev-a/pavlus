import type { Plugin } from "@pavlus/core";
export default function thread(): Plugin {
  const ctrl = new AbortController();
  let last: Element | null = null;
  return {
    name: "thread",
    init() {
      document.addEventListener(
        "keydown",
        (e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.isComposing &&
            e.target instanceof HTMLTextAreaElement &&
            e.target.matches("[data-send]")
          ) {
            e.preventDefault();
            e.target.form?.requestSubmit();
          }
        },
        { signal: ctrl.signal },
      );
    },
    handle() {
      const list = document.querySelector<HTMLElement>("[data-thread]");
      if (list && last !== list.lastElementChild) {
        list.scrollTop = list.scrollHeight;
        last = list.lastElementChild;
      }
    },
    dispose() {
      ctrl.abort();
      last = null;
    },
  };
}
