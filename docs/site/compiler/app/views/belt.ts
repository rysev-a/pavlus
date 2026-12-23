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
import { K } from "../tour.ts";
import { inOrder, type Unit } from "../unit.ts";
import { panel, wire } from "./common.ts";

const STATIONS = [
  ["template", "Template"],
  ["chunks", "Chunks"],
  ["tokens", "Tokens"],
  ["data", "Data"],
  ["reads", "Reads"],
  ["code", "Update code"],
  ["patches", "Patches"],
  ["dom", "DOM"],
] as const;

/** One line of the factory: a piece moves to the right until it is a patch. */
export function belt(n: Now): string {
  const open = n.parsing
    ? ["template", "chunks", "tokens", "data"]
    : n.phase === "reads"
      ? ["template", "data", "reads"]
      : n.phase === "code"
        ? ["data", "reads", "code"]
        : ["code", "patches", "dom"];
  const here = {
    split: "chunks",
    tokens: "tokens",
    data: "data",
    reads: "reads",
    code: "code",
    run: n.scene?.applied ? "dom" : "patches",
  }[n.phase];
  const strip = `<ol class="strip">${STATIONS.map(([id, title]) => `<li class="${open.includes(id) ? "is-open" : ""}${id === here ? " is-here" : ""}">${title}</li>`).join("")}</ol>`;

  const u = n.unit;
  const line = u.lines.find((l) => l.no === n.step.line);
  const chunks = line?.chunks ?? [];
  const stored = (id: number): boolean => {
    const ch = u.chunks[id];
    const node = ch.nid === null ? null : u.nodes.get(ch.nid)!;
    const it = node?.items.find((x) => x.chunks.includes(id));
    return it ? n.has(K.item(u.index, node!.nid, it.path)) : false;
  };
  const cards = (unit: Unit): string =>
    inOrder(unit)
      .map((x) => cardHtml(n, unit, x, { empty: n.parsing }))
      .join("");

  const cols: string[] = [];
  const wires: string[] = [];
  if (n.parsing) {
    cols.push(
      panel(
        "Template",
        "read line by line",
        eachUnit(n, (x) => sourceHtml(n, x)),
        "c-src",
      ),
      panel(
        "Chunks",
        line ? `line ${line.no}, piece by piece` : "one line at a time",
        `<div class="stack">${chunks.map((ch) => chunkHtml(n, u, ch, true, stored(ch.id) && !n.fresh(K.chunk(u.index, ch.id)) ? " is-stored" : "")).join("")}</div>`,
        "c-chunks",
      ),
      panel(
        "Tokens",
        "only inside expressions",
        `<div class="stack">${chunks.map((ch) => tokensHtml(n, u, ch)).join("") || `<div class="none">no expression yet</div>`}</div>`,
        "c-tokens",
      ),
      panel(
        "Data",
        "nodes, as the compiler keeps them",
        eachUnit(n, cards) || `<div class="none">empty</div>`,
        "c-data",
      ),
    );
    for (const ch of chunks) {
      const node = ch.nid === null ? null : u.nodes.get(ch.nid)!;
      const it = node?.items.find((x) => x.chunks.includes(ch.id));
      const item = it && K.item(u.index, node!.nid, it.path);
      const tok = ch.exprs.length ? K.token(u.index, ch.id, 0, 0) : null;
      if (tok && n.fresh(tok))
        wires.push(wire(K.chunk(u.index, ch.id), tok, "w-hole"));
      if (item && n.fresh(item)) {
        const last = ch.exprs.length ? ch.exprs.length - 1 : 0;
        wires.push(
          wire(
            tok
              ? K.token(u.index, ch.id, last, ch.exprs[last].toks.length - 1)
              : K.chunk(u.index, ch.id),
            item,
            `w-${ch.role}`,
          ),
        );
      }
    }
  } else if (n.phase === "reads") {
    cols.push(
      panel(
        "Template",
        "where the names stand",
        eachUnit(n, (x) => sourceHtml(n, x)),
        "c-src",
      ),
      panel(
        "Data",
        "the reads climb from child to parent",
        eachUnit(n, cards),
        "c-data wide",
      ),
    );
  } else if (n.phase === "code") {
    cols.push(
      panel("Data", "what the generator reads", eachUnit(n, cards), "c-data"),
      panel(
        "Update code",
        "what it writes",
        eachUnit(n, (x) =>
          codeHtml(n, x, { fn: n.step.id === "render" ? "render" : "diff" }),
        ),
        "c-code",
      ),
    );
    if (n.step.nid !== null) {
      const own = u.nodes.get(n.step.nid)!;
      for (const it of own.items)
        if (it.exprs.length && n.step.id.endsWith(`:${it.path}`))
          wires.push(
            wire(
              K.item(u.index, own.nid, it.path),
              n.step.focus.find((k) => k.startsWith("k:")) ?? "",
              "w-hole",
            ),
          );
    }
  } else {
    cols.push(
      `<div class="col2">${panel("State", n.scene?.label ?? "", stateHtml(n), "c-state")}${panel(
        "Update code",
        "✓ opened, ✗ skipped",
        eachUnit(n, (x) => codeHtml(n, x)),
        "c-code",
      )}</div>`,
      `<div class="col2">${panel("Patches", "what diff returns", listHtml(n) + patchesHtml(n), "c-patches")}${panel("DOM", n.scene?.applied ? "after the patches" : "still the old one", domHtml(n), "c-dom")}</div>`,
    );
    const s = n.scene;
    if (s)
      s.patches.slice(s.patches.length - s.fresh).forEach((f, j) => {
        wires.push(
          wire(
            K.code(f.unit, f.i),
            K.patch(s.change, s.patches.length - s.fresh + j),
            "w-hole",
          ),
        );
      });
  }
  return `${strip}<div class="belt ph-${n.parsing ? "parse" : n.phase}">${cols.join("")}</div>${wires.join("")}`;
}
