import { createRouterPlugin } from "@pavlus/client/plugins/router";
import { type Effect, type Plugin, viewOf } from "@pavlus/client";
import { mountComponent } from "../shared/mount.ts";
import { handle, initial, select, type State } from "./orbit-guide-app.ts";
import template from "./orbit-guide.pavlus";

const root = document.getElementById("orbit-guide")!;
const label = (window as Window & { pavlusLabel?: (s: string) => string })
  .pavlusLabel;
const book = JSON.parse(
  document.getElementById("orbit-book")!.textContent!,
  (key, value) =>
    label &&
    typeof value === "string" &&
    ["part", "title", "lead", "body", "check"].includes(key)
      ? label(value)
      : value,
);
const progress = "pavlus.orbit.completed";
const events = new AbortController();
// Keep the first edit in view when lines wrap or an expanded file collapses.
// Unrelated paints (copy, filtering, progress) leave manual scrolling alone.
const snapshots = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const first = target.querySelector<HTMLElement>(".added");
    if (!first || target.classList.contains("full")) continue;
    const lineHeight = parseFloat(getComputedStyle(target).lineHeight);
    target.scrollTop =
      first.offsetTop - Math.min(target.clientHeight / 4, 4 * lineHeight);
  }
});
let current = initial(book);
const reader: Plugin<Effect> = {
  handle(e, dispatch) {
    if (e.type === "mounted") {
      try {
        dispatch({
          id: "restore",
          payload: JSON.parse(localStorage.getItem(progress) ?? "[]"),
        });
      } catch {
        /* Storage can be disabled for local documents. */
      }
    }
    if (e.type === "painted") {
      const before = e.prev as State,
        after = e.next as State;
      current = after;
      if (before.current !== after.current) {
        const heading = root.querySelector("h1")!;
        document.title = heading.textContent + " · Orbit guide · Pavlus";
        heading.focus({ preventScroll: true });
        window.scrollTo(0, 0);
        snapshots.disconnect();
        for (const pre of root.querySelectorAll("pre.snapshot"))
          snapshots.observe(pre);
      }
      if (before.current !== after.current || (!before.open && after.open)) {
        const list = root.querySelector<HTMLElement>(".chapters")!;
        const active = list.querySelector<HTMLElement>('[aria-current="page"]');
        if (active) list.scrollTop = active.offsetTop - list.clientHeight / 2;
      }
    }
    if (e.type === "persist") {
      try {
        localStorage.setItem(progress, JSON.stringify(e.done));
      } catch {
        /* Session progress still works. */
      }
    }
    if (e.type === "copy") {
      const index = Number(e.index),
        chapter = Number(e.chapter);
      const code = current.book[chapter].steps[index].sample!.code;
      const finish = (failed: boolean) => {
        if (events.signal.aborted) return;
        if (failed && chapter === current.current) {
          const pre = root.querySelector('[data-sample="' + index + '"]');
          if (pre) window.getSelection()?.selectAllChildren(pre);
        }
        dispatch({ id: "copied", payload: { chapter, index, failed } });
      };
      if (navigator.clipboard)
        navigator.clipboard.writeText(code).then(
          () => finish(false),
          () => finish(true),
        );
      else finish(true);
    }
  },
  dispose() {
    snapshots.disconnect();
    events.abort();
  },
};
mountComponent(
  root,
  current,
  viewOf(template, { select })!,
  handle,
  ["reader", reader],
  { router: createRouterPlugin() },
);
