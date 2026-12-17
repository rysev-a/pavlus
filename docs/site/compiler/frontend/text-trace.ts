import { DomPlugin } from "@pavlus/client/plugins/dom";
import type { Plan } from "../app/text.ts";
import { mountedNodes } from "./memory.ts";
import { apply, build, nodeAt } from "./place.ts";

// Each example ends in the same dynamic Text node. Keep the original object
// for the identity check, never as an input to either renderer.
function observe(root: HTMLElement, ids?: ReadonlyMap<string, Node>) {
  const parent = root.querySelector("p")!;
  const original = parent.lastChild!;
  let outside: Text | undefined;
  function insertOutside() {
    outside = document.createTextNode("Outside");
    parent.insertBefore(outside, original);
  }
  function frame(resolved?: Node) {
    const keys = new Map(Array.from(ids ?? [], ([id, node]) => [node, id]));
    return {
      html: parent.outerHTML,
      children: Array.from(parent.childNodes, (node, i) => ({
        kind:
          node.nodeType === 8
            ? "marker"
            : node.nodeType === 3
              ? "Text"
              : "<" + node.nodeName.toLowerCase() + ">",
        value: node.textContent ?? "",
        id: keys.get(node),
        index: i,
        original: node === original,
        selected: node === resolved,
        outside: node === outside,
      })),
    };
  }
  return { original, insertOutside, frame };
}
export type Frame = ReturnType<ReturnType<typeof observe>["frame"]>;

export function traceText({
  views,
  prev,
  next,
  patches,
  orders,
  byId,
  byPosition,
  scenario,
}: Plan) {
  const root = document.createElement("div");
  const positional = document.createElement("div");
  const dom = new DomPlugin();
  const ctx = { getState: () => prev, dispatch() {}, dispatchEffect() {} };
  dom.mount(root, views.id, { ctx });
  try {
    positional.append(...views.position.view.render(prev).map(build));
    const nodes = mountedNodes(dom, root);
    const left = observe(root, nodes);
    const right = observe(positional);
    const before = [left.frame(), right.frame()];

    // Apply earlier operations first. The last text order uses the resulting
    // sibling positions. An outside insertion is deliberately absent from state.
    dom.update(
      root,
      patches.filter((p) => p.op !== "text"),
    );
    apply(
      positional,
      orders.filter((o) => o.op !== "text"),
    );
    if (scenario === "outside") {
      left.insertOutside();
      right.insertOutside();
    }
    const ready = [left.frame(), right.frame()];
    const a = byId && nodes.get(byId.id);
    const b = byPosition && nodeAt(positional, byPosition.at);
    const located = [left.frame(a), right.frame(b)];

    if (byId) dom.update(root, [byId]);
    if (byPosition) apply(positional, [byPosition]);
    const after = [left.frame(a), right.frame(b)];

    // Compare the actual Text object in each mount to a fresh render.
    const expected = build(views.position.view.render(next)[0]).lastChild!
      .textContent;
    const verified = [left, right].map(({ original }, i) => {
      const current = after[i].children.find((node) => node.original);
      const resolved = i === 0 ? a : b;
      return current?.value === expected && (!byId || resolved === original);
    });
    return { before, ready, located, after, verified };
  } finally {
    dom.unmount(root);
  }
}
export type TextTrace = ReturnType<typeof traceText>;
