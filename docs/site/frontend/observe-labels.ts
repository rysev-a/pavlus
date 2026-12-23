import { translate, attributes, excluded } from "./localize.ts";

declare global {
  interface Window {
    pavlusLabels?: Record<string, string>;
    pavlusLabel?: (s: string) => string;
  }
}

export function observeLabels(signal?: AbortSignal) {
  const dictionary = window.pavlusLabels;
  if (!dictionary) return;
  const label = (value: string) => translate(value, dictionary);
  window.pavlusLabel = label;
  // The SSR view already has translated text. Watch subsequent DOM writes
  // from plugins (e.g. live diagram captions) and leave code alone.
  const converted = new WeakMap<Text, string>();
  function visit(node: Node) {
    if (node instanceof Text) {
      if (
        !node.parentElement ||
        node.parentElement.closest(excluded) ||
        converted.get(node) === node.data
      )
        return;
      const text = label(node.data);
      if (text !== node.data) {
        converted.set(node, text);
        node.data = text;
      }
    } else if (node instanceof Element && !node.closest(excluded)) {
      for (const attr of attributes) {
        const value = node.getAttribute(attr);
        if (value !== null && label(value) !== value)
          node.setAttribute(attr, label(value));
      }
      node.childNodes.forEach(visit);
    }
  }
  const observer = new MutationObserver((records) => {
    for (const change of records) {
      if (change.type === "characterData") visit(change.target);
      else change.addedNodes.forEach(visit);
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  signal?.addEventListener(
    "abort",
    () => {
      observer.disconnect();
      delete window.pavlusLabel;
    },
    { once: true },
  );
}
