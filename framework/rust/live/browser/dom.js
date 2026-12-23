function node(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  return t.content.firstElementChild;
}
export function patch(root, [op, path, a, b]) {
  const el = path.reduce((p, i) => p.children[i], root);
  switch (op) {
    case "text":
      el.textContent = a;
      break;
    case "attr":
      if (b == null) el.removeAttribute(a);
      else el.setAttribute(a, b);
      if (a === "value") el.value = b ?? "";
      if (a === "selected") el.selected = b != null;
      if (a === "checked") el.checked = b != null;
      break;
    case "html":
      el.innerHTML = a;
      break;
    case "replace":
      el.replaceWith(node(a));
      break;
    case "list": {
      // Resolve a single operation directly. Multiple operations refer to
      // the original sibling order and still need a stable snapshot.
      const old = a.length + b.length === 1 ? el.children : Array.from(el.children);
      for (const i of a) old[i].remove();
      for (const [source, before] of b) {
        const anchor = before == null ? null : old[before] ?? null;
        if (typeof source !== "number") el.insertBefore(node(source), anchor);
        else if (el.moveBefore) el.moveBefore(old[source], anchor);
        else el.insertBefore(old[source], anchor);
      }
      break;
    }
  }
}
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
function invoke(wasm, fn, state) {
  const data = encoder.encode(JSON.stringify(state)),
    p = wasm.reserve(data.length);
  new Uint8Array(wasm.memory.buffer, p, data.length).set(data);
  const n = wasm[fn]();
  return decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.result(), n));
}

export default function dom() {
  let root, active, wasm, beforeRender;
  return {
    name: "dom",
    init(ctx) {
      root = ctx.root;
      beforeRender = ctx.beforeRender;
    },
    handle(effect, form) {
      if (effect.type === "invalid") {
        const field = form.elements.namedItem(effect.field);
        field.setCustomValidity(effect.reason);
        field.reportValidity();
        field.setCustomValidity("");
        return;
      }
      if (effect.type !== "render") return;
      const { view, previous, next } = effect;
      beforeRender?.(previous, next);
      if (view !== active) {
        const first = !active;
        active = view;
        wasm = new WebAssembly.Instance(view).exports;
        // Hydrate before patching to preserve drafts.
        const tree = document.createElement("template");
        tree.innerHTML = invoke(wasm, "render", first ? previous : next);
        if (!first || root.innerHTML !== tree.innerHTML) root.replaceChildren(tree.content);
        if (!first) return;
      }
      if (previous !== next)
        for (const edit of JSON.parse(invoke(wasm, "diff", next))) patch(root, edit);
    },
  };
}
