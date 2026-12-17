const fields = (form) => Object.fromEntries(new FormData(form));

function bind({ root, signal, dispatch }, notice) {
  function emit(binding, form) {
    if (notice && document.documentElement.dataset.status !== "live")
      return notice("Reconnecting. Try again in a moment.");
    const [id, key] = JSON.parse(binding);
    dispatch({ id, payload: { key, fields: form ? fields(form) : {} } }, form);
  }
  root.addEventListener(
    "click",
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return;
      const el = e.target.closest("[data-pv-click]");
      if (!el) return;
      e.preventDefault();
      emit(el.dataset.pvClick);
    },
    { signal },
  );
  root.addEventListener(
    "submit",
    (e) => {
      const form = e.target;
      if (!form.dataset.pvSubmit) return;
      e.preventDefault();
      if (!form.hasAttribute("aria-busy")) emit(form.dataset.pvSubmit, form);
    },
    { signal },
  );
}
