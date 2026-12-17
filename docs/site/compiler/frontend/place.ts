/**
 * Carries out orders that say where a node stands. There is nothing to keep:
 * each order is followed from the root again.
 */
import type { Note, Order, Place } from "../app/position.ts";

/** The node at the end of the way. */
export function nodeAt(root: Node, at: Place): Node {
  let node = root;
  for (const i of at) node = node.childNodes[i];
  return node;
}

export function build(note: Note): Node {
  if (note.t === "text") return document.createTextNode(note.text);
  const el = document.createElement(note.tag);
  for (const [k, v] of Object.entries(note.attrs ?? {})) el.setAttribute(k, v);
  el.append(...note.children.map(build));
  return el;
}

export function apply(root: Node, orders: Order[]): void {
  for (const o of orders) {
    if (o.op === "text") {
      nodeAt(root, o.at).textContent = o.text;
      continue;
    }
    const parent = nodeAt(root, o.at.slice(0, -1));
    const i = o.at[o.at.length - 1];
    if (o.op === "insert") {
      const before = parent.childNodes[i] ?? null;
      for (const n of o.nodes) parent.insertBefore(build(n), before);
    } else if (o.op === "move") {
      const from = o.from[o.from.length - 1];
      const moved = document.createDocumentFragment();
      for (let k = 0; k < o.count; k++) moved.append(parent.childNodes[from]);
      parent.insertBefore(moved, parent.childNodes[i] ?? null);
    } else
      for (let k = 0; k < o.count; k++)
        parent.removeChild(parent.childNodes[i]);
  }
}
