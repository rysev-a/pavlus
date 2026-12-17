export default function events() {
  let ctx,
    seq = 0,
    timer;
  const pending = new Map();
  function notice(message) {
    const box = document.getElementById("notice");
    box.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => (box.textContent = ""), 4000);
  }
  return {
    name: "ws",
    init(context) {
      ctx = context;
      bind(ctx, notice);
    },
    handle(effect, form) {
      if (effect.type === "notice") return notice(effect.text);
      if (effect.type === "send") return ctx.send(effect.data);
      if (effect.type !== "event") return;
      const message = effect.message;
      seq++;
      if (form) {
        form.setAttribute("aria-busy", "true");
        pending.set(seq, { form, values: JSON.stringify(fields(form)) });
      }
      ctx.send({ id: "event", message, url: ctx.getState().url, seq });
    },
    paint(previous, next, frame) {
      if (frame.notice) notice(frame.notice);
      const saved = pending.get(frame.ack);
      if (!saved) return;
      pending.delete(frame.ack);
      const { form, values } = saved;
      form.removeAttribute("aria-busy");
      if (!frame.notice && values === JSON.stringify(fields(form))) {
        form.reset();
        form.dispatchEvent(new Event("pavlus:sent", { bubbles: true }));
      }
    },
    disconnect() {
      clearTimeout(timer);
      document.getElementById("notice").textContent = "";
      for (const { form } of pending.values()) form.removeAttribute("aria-busy");
      pending.clear();
    },
  };
}
