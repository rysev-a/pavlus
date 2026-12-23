import type {
  Patch,
  View,
  VNode,
} from "../../../../framework/client/src/runtime/vnode.ts";

// A teaching model of the previous ID strategy, isolated from the DOM plugin.
// These slides exercise text, attributes and the two anchors of a conditional.
export class IdExample {
  readonly nodes = new Map<string, Node>();

  mount(root: Element, view: View, state: unknown) {
    root.append(...view.render(state).map((v) => this.build(v)));
  }

  private build(v: VNode): Node {
    let node: Node;
    if (v.t === "marker") node = document.createComment("");
    else if (v.t === "text") node = document.createTextNode(v.text);
    else {
      const el = document.createElement(v.tag);
      for (const [key, value] of Object.entries(v.attrs))
        el.setAttribute(key, value);
      el.append(...v.children.map((child) => this.build(child)));
      node = el;
    }
    if (v.id !== undefined) this.nodes.set(v.id, node);
    return node;
  }

  update(patches: Patch[]) {
    for (const p of patches) {
      if (p.op === "text") {
        const node = this.nodes.get(p.id)!;
        node.textContent = p.text;
      } else if (p.op === "insert" && "before" in p) {
        const ref = this.nodes.get(p.before)!;
        for (const v of p.nodes)
          ref.parentNode!.insertBefore(this.build(v), ref);
      } else if (p.op === "clear") {
        const from = this.nodes.get(p.from)!;
        const end = this.nodes.get(p.to)!;
        while (from.nextSibling && from.nextSibling !== end) {
          const removed = from.nextSibling;
          for (const [id, node] of this.nodes)
            if (removed.contains(node)) this.nodes.delete(id);
          removed.remove();
        }
      } else if (p.op === "attr") {
        (this.nodes.get(p.id) as Element).setAttribute(p.name, p.value);
      } else throw Error("Unsupported ID lesson operation " + p.op);
    }
  }

  unmount(root: Element) {
    root.replaceChildren();
    this.nodes.clear();
  }
}
