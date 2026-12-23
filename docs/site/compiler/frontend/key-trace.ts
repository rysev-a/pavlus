import { board, type Example } from "../app/keys.ts";
import { apply, build, nodeAt } from "./place.ts";

/** Observe the DOM independently. Only the numeric orders reach apply(). */
export function trace(plan: Example) {
  const { prev, next, before, after, original, orders } = plan;
  const root = document.createElement("div");
  root.append(...board.view.render(prev).map(build));
  const main = root.firstChild!;
  const old = new Map(
    before.map(({ item, start, width }) => [
      item.id,
      Array.from({ length: width }, (_, j) => main.childNodes[start + j]),
    ]),
  );
  const text = old.get(original.id)![0].firstChild!.firstChild!;
  const target = orders.find((o) => o.op === "text")!;
  const frames = [text.textContent];
  for (const order of orders) {
    if (order === target && nodeAt(root, target.at) !== text)
      throw new Error("The new path missed the original text node");
    apply(root, [order]);
    frames.push(text.textContent);
  }

  let kept = 0;
  for (const { item, start, width } of after) {
    const prior = old.get(item.id);
    if (!prior) continue;
    for (let j = 0; j < Math.min(width, prior.length); j++) {
      if (main.childNodes[start + j] !== prior[j])
        throw new Error(`Replaced a surviving node for key ${item.id}`);
    }
    kept++;
  }
  const fresh = build(board.view.render(next)[0]);
  if (!main.isEqualNode(fresh) || nodeAt(root, target.at) !== text)
    throw new Error("Applied orders differ from a fresh render");
  if (
    root.querySelector("[id]") ||
    document.createTreeWalker(root, NodeFilter.SHOW_COMMENT).nextNode()
  )
    throw new Error("Unexpected DOM ID or marker");

  return { frames, kept };
}
