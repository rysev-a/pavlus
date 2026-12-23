import type { livePatches } from "../ssr/mod.ts";

export type Block = { slot: string } & (
  { html: string } | { patches: ReturnType<typeof livePatches> }
);

/** Index only the changed region. Text anchors delimit even initially empty
 * values, and block anchors survive reorders. No component code is needed. */
export function applyBlock(block: Block) {
  const root = document.getElementById(block.slot);
  if (!root) throw Error("Missing live region");
  if ("html" in block) {
    root.innerHTML = block.html;
    return;
  }
  const nodes = new Map<string, Node>();
  function index(parent: Node) {
    const walker = document.createTreeWalker(
      parent,
      NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_ELEMENT,
    );
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n instanceof Element) {
        const id = n.getAttribute("data-pv");
        if (id != null) nodes.set(id, n);
      } else if (n.nodeValue?.startsWith("p:"))
        nodes.set(decodeURIComponent(n.nodeValue.slice(2)), n);
    }
  }
  index(root);
  function at(id: string) {
    const n = nodes.get(id);
    if (!n) throw Error("Unknown live anchor " + id);
    return n;
  }
  for (const p of block.patches) {
    switch (p.op) {
      case "attr":
        (at(p.id) as Element).setAttribute(p.name, p.value);
        break;
      case "rmAttr":
        (at(p.id) as Element).removeAttribute(p.name);
        break;
      case "text": {
        const start = at(p.id);
        if (start.nextSibling?.nodeType === Node.TEXT_NODE)
          start.nextSibling.nodeValue = p.text;
        else
          start.parentNode!.insertBefore(
            document.createTextNode(p.text),
            start.nextSibling,
          );
        break;
      }
      case "clearChildren":
        (at(p.id) as Element).replaceChildren();
        break;
      case "insert": {
        const target = "before" in p ? at(p.before) : null;
        const parent = "parent" in p ? at(p.parent) : target!.parentNode!;
        const template = document.createElement("template");
        template.innerHTML = p.html;
        index(template.content);
        parent.insertBefore(template.content, target);
        break;
      }
      default: {
        const range = document.createRange(),
          from = at(p.from),
          to = at(p.to);
        if (p.op === "clear") {
          range.setStartAfter(from);
          range.setEndBefore(to);
        } else {
          range.setStartBefore(from);
          range.setEndAfter(to);
        }
        if (p.op === "move") {
          const before = "before" in p ? at(p.before) : null;
          const parent = "parent" in p ? at(p.parent) : before!.parentNode!;
          parent.insertBefore(range.extractContents(), before);
        } else range.deleteContents();
      }
    }
  }
}
