export default function panel() {
  let dialog, render;
  return {
    name: "panel",
    init(ctx) {
      render = ctx.render;
      dialog = document.createElement("dialog");
      dialog.className = "draft-preview";
      dialog.setAttribute("aria-label", "Reply preview");
      dialog.addEventListener("close", () => ctx.dispatch({ id: "close" }), { signal: ctx.signal });
      document.body.append(dialog);
    },
    handle({ text, words }) {
      render(dialog, { text, words, single: words === 1 });
      dialog.showModal();
    },
    dispose() {
      dialog?.remove();
    },
  };
}
