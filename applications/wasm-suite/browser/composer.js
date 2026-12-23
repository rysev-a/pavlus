// Used by Nodum threads and Orbit direct messages. The active application
// decides whether a typing notification should leave the browser.
export default function composer() {
  let dispatch,
    follow,
    root,
    last = -Infinity;
  const selector = "form[data-chat] textarea";
  function busy(value) {
    const button = root.querySelector("[data-preview]");
    if (button) {
      button.disabled = value;
      button.setAttribute("aria-busy", String(value));
    }
  }
  return {
    name: "composer",
    init(ctx) {
      root = ctx.root;
      dispatch = ctx.dispatch;
      const { signal } = ctx;
      root.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target.matches(selector)) {
            e.preventDefault();
            e.target.form.requestSubmit();
          }
        },
        { signal },
      );
      root.addEventListener(
        "input",
        (e) => {
          const now = performance.now();
          if (e.target.matches(selector) && now - last >= 1200) {
            last = now;
            dispatch({ id: "composer.typing" });
          }
        },
        { signal },
      );
      root.addEventListener(
        "pavlus:sent",
        (e) => {
          if (e.target.matches("[data-chat]")) e.target.scrollIntoView({ block: "nearest" });
        },
        { signal },
      );
    },
    before(prev, next) {
      follow =
        prev.url === next.url && document.documentElement.scrollHeight - scrollY - innerHeight < 60;
    },
    paint(prev, next) {
      if (follow && prev !== next) scrollTo(0, document.documentElement.scrollHeight);
    },
    dispose() {
      busy(false);
    },
    handle(effect) {
      if (effect.type === "busy") busy(effect.value);
      if (effect.type === "read")
        dispatch({ id: "composer.draft", draft: root.querySelector(selector).value });
      if (effect.type === "focus") root.querySelector(selector)?.focus({ preventScroll: true });
    },
  };
}
