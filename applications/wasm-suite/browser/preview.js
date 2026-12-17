// This child only knows the draft and its own panel.
export default function preview(message) {
  if (message.id !== "open") return [];
  const text = message.draft.trim();
  const words = text ? text.split(/\s+/u).length : 0;
  return [{ plugin: "panel", type: "show", text, words }];
}
