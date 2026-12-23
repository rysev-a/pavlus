import type { ListMove } from "../../component/list-drag.ts";

// A single binding per list. Never read a key from an external data transfer.
export function bindReorder(
  list: Element,
  active: () => boolean,
  send: (event: Event, move: ListMove) => void,
) {
  const key = (el: Element) => el.getAttribute("data-drag-key");
  const row = (event: Event) => {
    const target = (event.target as Element)?.closest?.("[data-drag-key]");
    return target?.parentElement === list ? target : null;
  };
  let source: Element | null = null;
  let originalKey: string | null = null;
  let over: Element | null = null;
  function highlight(target: Element | null) {
    if (over === target) return;
    over?.removeAttribute("data-drop-target");
    over = target;
    over?.setAttribute("data-drop-target", "");
  }
  function clear() {
    highlight(null);
    source?.removeAttribute("data-dragging");
    source?.removeEventListener("dragend", clear);
    source = null;
    originalKey = null;
  }
  function move(event: Event, from: Element, to: Element) {
    const fromKey = key(from),
      toKey = key(to);
    if (fromKey !== null && toKey !== null && fromKey !== toKey)
      send(event, { fromKey, toKey });
  }
  list.addEventListener("dragstart", (event) => {
    clear();
    const item = row(event);
    if (!active() || !item || event.target !== item) return;
    const transfer = (event as DragEvent).dataTransfer;
    if (transfer) {
      transfer.setData("text/plain", "move");
      transfer.effectAllowed = "move";
    }
    source = item;
    originalKey = key(item);
    item.setAttribute("data-dragging", "");
    // A row removed mid-drag may no longer bubble dragend to its list.
    item.addEventListener("dragend", clear, { once: true });
  });
  list.addEventListener("dragover", (event) => {
    if (!active() || source?.parentElement !== list) return;
    const target = row(event);
    highlight(target === source ? null : target);
    if (target) event.preventDefault();
  });
  list.addEventListener("dragleave", (event) => {
    const next = (event as DragEvent).relatedTarget;
    if (!next || !("nodeType" in next) || !list.contains(next as Node))
      highlight(null);
  });
  list.addEventListener("drop", (event) => {
    const from = source,
      target = row(event),
      started = originalKey;
    clear();
    if (!active() || from?.parentElement !== list || !target) return;
    event.preventDefault();
    if (key(from) === started) move(event, from, target);
  });
  list.addEventListener("click", (event) => {
    const from = row(event);
    if (!active() || !from) return;
    const button = (event.target as Element).closest("[data-drag-step]");
    if (!button || !from.contains(button)) return;
    const step = button.getAttribute("data-drag-step");
    const to =
      step === "up"
        ? from.previousElementSibling
        : step === "down"
          ? from.nextElementSibling
          : null;
    if (!to) return;
    move(event, from, to);
    // Browsers can drop keyboard focus when a keyed node moves.
    if (button.isConnected) {
      const focus = !(step === "up"
        ? from.previousElementSibling
        : from.nextElementSibling)
        ? from.querySelector<HTMLElement>(
            step === "up" ? '[data-drag-step="down"]' : '[data-drag-step="up"]',
          )
        : (button as HTMLElement);
      focus?.focus({ preventScroll: true });
    }
  });
}
