/**
 * The live slides of the second deck: a compiled template on a real page,
 * painted by the DOM plugin of pavlus, with the browser counting each change.
 */
import { DomPlugin } from "../../../../framework/client/src/plugins/dom/mod.ts";
import type { Patch } from "../../../../framework/client/src/runtime/vnode.ts";
import { type Place, stateOf, VARIANTS } from "../app/lines.ts";

export interface LivePage {
  set(name: string): Patch[];
  stop(): void;
}

/** Mounts the page; `touched` hears which box changed, and how often now. */
export function livePage(
  root: HTMLElement,
  name: string,
  touched: (box: number, times: number) => void,
): LivePage {
  const { view } = VARIANTS[root.dataset.place as Place];
  let state = stateOf(name);
  const ctx = {
    dispatch() {},
    getState: () => state as never,
    dispatchEffect() {},
  };
  const dom = new DomPlugin();
  dom.init(ctx);
  dom.mount(root, view, { ctx });

  // the boxes in the order of their numbers
  const [p, span, a] = ["p", "span", "a"].map((x) => root.querySelector(x)!);
  const boxes: Node[] = [
    p,
    span,
    span.firstChild!,
    span.nextSibling!,
    a,
    a.firstChild!,
  ];
  const times = boxes.map(() => 0);
  const count = (records: MutationRecord[]): void => {
    for (const r of records) {
      const i = boxes.indexOf(r.target);
      if (i >= 0) touched(i, ++times[i]);
    }
  };
  const watch = new MutationObserver(count);
  watch.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  return {
    set(next) {
      const prev = state;
      state = stateOf(next);
      const patches = view.diff(prev, state);
      dom.update(root, patches);
      count(watch.takeRecords());
      return patches;
    },
    stop() {
      watch.disconnect();
      dom.unmount(root);
    },
  };
}
