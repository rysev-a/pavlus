import {
  cardHtml,
  chunkHtml,
  codeHtml,
  domHtml,
  eachUnit,
  listHtml,
  Now,
  patchesHtml,
  sourceHtml,
  stateHtml,
  tokensHtml,
} from "../parts.ts";
import { esc, K } from "../tour.ts";
import type { Unit } from "../unit.ts";
import { panel, wire } from "./common.ts";

/** The AST grows like a tree; reads climb up it, the update walks down it. */
export function tree(n: Now): string {
  const wires: string[] = [];

  /** Chunks of the line that are not in a field yet wait under their node. */
  const tray = (u: Unit, nid: number): string => {
    if (!n.parsing || n.step.unit !== u.index) return "";
    const line = u.lines.find((l) => l.no === n.step.line);
    const node = u.nodes.get(nid)!;
    const waiting = (line?.chunks ?? []).filter((ch) => {
      if (ch.nid !== nid) return false;
      const it = node.items.find((x) => x.chunks.includes(ch.id));
      const item = it && K.item(u.index, nid, it.path);
      return (
        !item ||
        !n.has(item) ||
        (n.fresh(item) &&
          ch.exprs.length > 0 &&
          n.fresh(K.token(u.index, ch.id, 0, 0)))
      );
    });
    const html = waiting
      .map((ch) => {
        const toks = tokensHtml(n, u, ch, false);
        return toks || (ch.field === "type" ? "" : chunkHtml(n, u, ch, false));
      })
      .join("");
    return html ? `<div class="tray">${html}</div>` : "";
  };

  const draw = (u: Unit, nid: number): string => {
    if (!n.has(K.node(u.index, nid))) return "";
    const node = u.nodes.get(nid)!;
    const kids = node.children.filter((k) => n.has(K.node(u.index, k)));
    for (const k of kids) {
      const as =
        n.scene && !n.scene.applied
          ? n.scene.nodes[`${u.index}:${k}`]
          : undefined;
      wires.push(
        wire(
          K.node(u.index, nid),
          K.node(u.index, k),
          `w-tree${as === "skip" ? " is-dim" : as ? " is-live" : ""}${n.fresh(K.node(u.index, k)) ? " is-new" : ""}`,
          "v",
        ),
      );
    }
    const child =
      node.node.type === "embed" && node.node.component !== null
        ? n.t.units[u.children[node.node.component]]
        : null;
    for (const r of child?.roots ?? [])
      wires.push(
        wire(K.node(u.index, nid), K.node(child!.index, r), "w-call", "v"),
      );
    const sub =
      node.node.type === "if"
        ? node.node.branches
            .map((_, b) => {
              const own = kids.filter((k) => u.nodes.get(k)!.branch === b);
              return own.length
                ? `<div class="branch"><em>branch ${b}</em><div class="kids">${own.map((k) => draw(u, k)).join("")}</div></div>`
                : "";
            })
            .join("")
        : kids.map((k) => draw(u, k)).join("");
    return `<div class="tn">${cardHtml(n, u, node, { extra: tray(u, nid) })}${sub ? `<div class="kids">${sub}</div>` : ""}</div>`;
  };

  const forest = eachUnit(n, (u) => {
    const trees = u.roots.map((r) => draw(u, r)).join("");
    return trees ? `<div class="forest">${trees}</div>` : "";
  });
  const side =
    n.parsing || n.phase === "reads"
      ? panel(
          "Template",
          "the tree grows from it",
          eachUnit(n, (u) => sourceHtml(n, u)),
          "c-src",
        )
      : n.phase === "code"
        ? panel(
            "Update code",
            "written node by node",
            eachUnit(n, (u) =>
              codeHtml(n, u, {
                fn: n.step.id === "render" ? "render" : "diff",
              }),
            ),
            "c-code",
          )
        : `${panel(
            "Update code",
            "✓ opened, ✗ skipped",
            eachUnit(n, (u) => codeHtml(n, u)),
            "c-code",
          )}${panel("Patches", "what diff returns", listHtml(n) + patchesHtml(n), "c-patches")}${n.scene?.applied ? panel("DOM", "after the patches", domHtml(n), "c-dom") : ""}`;
  return `<div class="two"><div class="side">${side}</div>${panel(
    "Tree of nodes",
    n.phase === "run"
      ? "the update walks down and stops at closed guards"
      : "TemplateAst",
    `${n.phase === "run" ? `<div class="top-state">${stateHtml(n)}</div>` : ""}<div class="tree" data-fit>${forest || `<div class="none">${esc("no node yet")}</div>`}</div>`,
    "c-tree",
  )}</div>${wires.join("")}`;
}
