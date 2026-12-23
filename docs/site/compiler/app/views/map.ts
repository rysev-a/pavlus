import {
  chunkHtml,
  codeHtml,
  domHtml,
  itemHtml,
  listHtml,
  Now,
  patchesHtml,
  readsHtml,
  stateHtml,
  tokensHtml,
} from "../parts.ts";
import { segments } from "../scan.ts";
import { esc, K } from "../tour.ts";
import type { NodeInfo, Unit } from "../unit.ts";
import { panel } from "./common.ts";

const PART: Record<string, string> = {
  pick: "which branch",
  swap: "another branch",
  same: "same branch",
  call: "algorithm",
  common: "same key",
  child: "child diff",
};

/** Every line of the template in a row, every stage in a column. */
export function map(n: Now): string {
  const t = n.t;
  // where each change ended up, as far as the steps have gone
  const runs = t.lesson.changes.map((_, j) => {
    let last = null as Now["scene"];
    for (let i = 0; i <= n.i; i++)
      if (t.steps[i].scene?.change === j) last = t.steps[i].scene;
    const first = t.steps.findIndex((s) => s.scene?.change === j);
    return { scene: last, first };
  });
  const jump = (key: string): string => {
    const b = t.born.get(key);
    return b === undefined ? "" : ` data-go="${b}"`;
  };

  const row = (u: Unit, no: number): string => {
    const line = u.lines[no - 1];
    const nodes = [...u.nodes.values()]
      .filter((x) => x.line === no)
      .sort((a, b) => a.nid - b.nid);
    if (line.kind === "blank" || line.kind === "comment") return "";
    const here = n.step.unit === u.index && n.step.line === no;
    const text = segments(line)
      .map((s) =>
        s.chunk
          ? `<span class="sp" data-k="${K.src(u.index, s.chunk.id)}" data-n="${u.index}:${s.chunk.nid}" data-f="${esc(s.chunk.field)}">${s.chunk.segs.map((g) => `<span class="r-${g.role}">${esc(g.text)}</span>`).join("")}</span>`
          : `<span class="pt">${esc(s.text)}</span>`,
      )
      .join("");
    const pieces = line.chunks
      .map((ch) => {
        const node = ch.nid === null ? null : u.nodes.get(ch.nid)!;
        const it = node?.items.find((x) => x.chunks.includes(ch.id));
        if (it && n.has(K.item(u.index, node!.nid, it.path))) return "";
        if (!it && node && !n.fresh(K.chunk(u.index, ch.id))) return "";
        return tokensHtml(n, u, ch, false) || chunkHtml(n, u, ch, false);
      })
      .join("");
    const owned = (x: NodeInfo): string =>
      x.items
        .filter(
          (it) =>
            it.chunks.length === 0 ||
            it.chunks.some((id) => u.chunks[id].line === no),
        )
        .map((it) => itemHtml(n, u, x, it))
        .join("");
    const cont =
      (line.kind === "else" || line.kind === "case") && line.nid !== null
        ? [u.nodes.get(line.nid)!]
        : [];
    const data = [...cont, ...nodes]
      .filter((x) => n.has(K.node(u.index, x.nid)))
      .map(
        (x) =>
          `<span class="mini ty-${x.node.type}${n.on(K.node(u.index, x.nid))}" data-n="${u.index}:${x.nid}" data-k="${cont.includes(x) ? `m:${K.node(u.index, x.nid)}:${no}` : K.node(u.index, x.nid)}"><i>${x.node.type} #${x.nid}</i>${owned(x)}</span>`,
      )
      .join("");
    const reads = nodes
      .map((x) => {
        const r = readsHtml(n, u, x);
        return r ? `<span class="rr"><i>#${x.nid}</i>${r}</span>` : "";
      })
      .join("");
    const mine = (nid: number | null): boolean =>
      nodes.some((x) => x.nid === nid);
    const lines = u.code.filter(
      (l) =>
        l.fn === "diff" &&
        l.text &&
        mine(l.owner) &&
        n.has(K.code(u.index, l.i)),
    );
    // the code of this step in full, of every other step as a name
    const lit = (l: (typeof lines)[number]): boolean =>
      n.phase === "run"
        ? n.scene!.at.includes(`${u.index}:${l.i}`)
        : n.focus.has(K.code(u.index, l.i));
    const shown = here ? lines.filter(lit).slice(0, 12) : [];
    const code = lines.length
      ? `<span class="sum">${[...new Set(lines.map((l) => l.group))]
          .map((g) => {
            const it = nodes.flatMap((x) => x.items).find((x) => x.path === g);
            const own = lines.filter((l) => l.group === g);
            return `<span class="gr${g === "guard" ? " gr-guard" : ""}${own.some(lit) ? " is-on" : ""}" title="${esc(own.map((l) => l.text.trim()).join("\n"))}" data-k="g:${u.index}:${nodes[0].nid}:${g}">${esc(it?.label || PART[g] || g)}</span>`;
          })
          .join(
            "",
          )}</span>${shown.length ? codeHtml(n, u, { only: (l) => shown.includes(l), trim: true }) : ""}`
      : n.has(K.code(u.index, u.code.find((l) => l.group === "shell")!.i)) &&
          nodes.length > 0 &&
          nodes.every((x) => !x.reads.length)
        ? `<span class="nul">none</span>`
        : "";
    const verdicts = runs
      .map(({ scene, first }, j) => {
        if (!scene) return `<td class="vd" data-go="${first}"></td>`;
        const states = nodes.map((x) => scene.nodes[`${u.index}:${x.nid}`]);
        const fired = scene.patches.filter(
          (f) => f.unit === u.index && mine(f.nid),
        );
        const cls = fired.length
          ? "patch"
          : states.includes("open")
            ? "open"
            : states.includes("skip")
              ? "skip"
              : "";
        const word = {
          patch: [...new Set(fired.map((f) => f.patch.op))].join(", "),
          open: "checked",
          skip: "skipped",
          "":
            nodes.length && nodes.every((x) => !x.reads.length) ? "static" : "",
        }[cls];
        return `<td class="vd v-${cls || "none"}${n.scene?.change === j && here ? " is-on" : ""}" data-go="${first}">${word}</td>`;
      })
      .join("");
    const firstCode = u.code.find((l) => l.fn === "diff" && mine(l.owner));
    return `<tr class="${here ? "is-cur is-on" : ""}" data-flip data-k="${K.line(u.index, no)}"><th${jump(K.line(u.index, no))}><span class="no">${no}</span>${text}</th><td${jump(K.line(u.index, no))}>${data}${pieces ? `<span class="pieces">${pieces}</span>` : ""}</td><td${nodes[0] ? jump(`${K.node(u.index, nodes[0].nid)}:reads`) : ""}>${reads}</td><td class="cd"${firstCode ? jump(K.code(u.index, firstCode.i)) : ""}>${code}</td>${verdicts}</tr>`;
  };

  const col = (id: string, title: string): string =>
    `<th class="${id === n.phase || (id === "data" && n.parsing) ? "is-here" : ""}">${title}</th>`;
  const body = [...t.units]
    .reverse()
    .map((u) => {
      const rows = u.lines.map((l) => row(u, l.no)).join("");
      return t.units.length > 1
        ? `<tr class="sep"><th colspan="${4 + runs.length}"><span>${esc(u.name)}</span></th></tr>${rows}`
        : rows;
    })
    .join("");
  const head = `<thead><tr><th>Template</th>${col("data", "Chunks, tokens, data")}${col("reads", "Reads")}${col("code", "Update code")}${t.lesson.changes.map((ch, j) => `<th class="run${n.scene?.change === j ? " is-here" : ""}">${esc(ch.label)}</th>`).join("")}</tr></thead>`;
  const foot =
    n.phase === "run"
      ? `<div class="foot">${panel("State", n.scene?.label ?? "", stateHtml(n), "c-state")}${panel("Patches", "what diff returns", listHtml(n) + patchesHtml(n), "c-patches")}${panel("DOM", n.scene?.applied ? "after the patches" : "still the old one", domHtml(n), "c-dom")}</div>`
      : "";
  return `<div class="mapped">${panel("The whole road", "press a cell to go to that moment", `<table class="map">${head}<tbody>${body}</tbody></table>`, "c-map")}${foot}</div>`;
}
