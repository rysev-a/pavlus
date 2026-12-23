import type { CodeLine } from "../emit.ts";
import {
  cardHtml,
  chunkHtml,
  codeHtml,
  codeText,
  compact,
  domHtml,
  eachUnit,
  listHtml,
  marksOf,
  Now,
  patchesHtml,
  sourceHtml,
  stateHtml,
  tokensHtml,
} from "../parts.ts";
import { esc, K, nameOf, show } from "../tour.ts";
import { inOrder, type NodeInfo, readSources, type Unit } from "../unit.ts";
import { panel } from "./common.ts";

/** The type of each field, as `framework/client/src/template/ast.ts` has it. */
const TYPES: Record<string, [string, [string, string][]]> = {
  element: [
    "ElementNode",
    [
      ["tag", "string"],
      ["classes", "string[]"],
      ["toggles", "ClassToggle[]"],
      ["attrs", "Attr[]"],
      ["events", "EventBinding[]"],
    ],
  ],
  text: ["TextNode", [["parts", "(string | Expr)[]"]]],
  if: [
    "IfNode",
    [
      ["match?", "Expr"],
      ["branches", "IfBranch[]"],
    ],
  ],
  for: [
    "ForNode",
    [
      ["item", "string"],
      ["index", "string | null"],
      ["of", "Expr"],
      ["key", "Expr | null"],
    ],
  ],
  embed: [
    "EmbedNode",
    [
      ["component", "string | null"],
      ["name", "string"],
      ["key", "Expr | null"],
      ["props", "Prop[]"],
    ],
  ],
  outlet: ["OutletNode", []],
};

/** A blank of the form with what is in it, or an empty line. */
function typeForm(n: Now, u: Unit, node: NodeInfo): string {
  const [name, fields] = TYPES[node.node.type];
  const card = cardHtml(n, u, node, { empty: true, reads: false });
  const cell = (group: string): string =>
    new RegExp(`<dt>${group}</dt><dd>(.*?)</dd></div>`).exec(card)?.[1] ?? "";
  return `<div class="form" data-n="${u.index}:${node.nid}"><div class="fh"><span class="j-k">interface</span> <b>${name}</b><span class="nid">#${node.nid}</span></div>${fields
    .map(([g, type]) => {
      const v = cell(g);
      const filled = v.includes("<span");
      return `<div class="fr${filled ? " is-filled" : ""}"><span class="fk">${g}</span><span class="ft">${esc(type)}</span><span class="blank">${filled ? v : ""}</span></div>`;
    })
    .join("")}</div>`;
}

/** The AST as it would be printed: what the parser returns. */
function printed(n: Now, u: Unit): string {
  const lines: string[] = [];
  const put = (depth: number, text: string, nid: number | null): void => {
    const here = nid !== null && n.step.unit === u.index && n.step.nid === nid;
    lines.push(
      `<div class="pl${here ? " is-on" : ""}"${nid === null ? "" : ` data-n="${u.index}:${nid}"`} data-flip data-k="j:${u.index}:${lines.length}" style="--in:${depth}">${text}</div>`,
    );
  };
  const key = (k: string): string => `<span class="r-attr">${k}</span>: `;
  const val = (v: unknown): string =>
    typeof v === "string"
      ? `<span class="str">${esc(show(v))}</span>`
      : esc(compact(v));
  const walk = (nids: number[], depth: number): void => {
    for (const nid of nids) {
      if (!n.has(K.node(u.index, nid))) continue;
      const x = u.nodes.get(nid)!;
      const groups = [...new Set(x.items.map((it) => it.group))];
      put(
        depth,
        `{ ${key("type")}${val(x.node.type)}, ${key("nid")}${nid},`,
        nid,
      );
      if (x.node.type === "if") {
        if (x.node.match && n.has(K.item(u.index, nid, "match")))
          put(depth + 1, `${key("match")}${val(x.node.match)},`, nid);
        put(depth + 1, `${key("branches")}[`, nid);
        x.items
          .filter((it) => it.group === "branches")
          .forEach((it, b) => {
            if (!n.has(K.item(u.index, nid, it.path))) return;
            const own = x.children.filter(
              (ch) =>
                u.nodes.get(ch)!.branch === b && n.has(K.node(u.index, ch)),
            );
            put(
              depth + 2,
              `{ ${key("test")}${val(it.raw)}, ${key("children")}[${own.length ? "" : "] },"}`,
              nid,
            );
            if (!own.length) return;
            walk(own, depth + 3);
            put(depth + 2, "] },", nid);
          });
        put(depth + 1, "]", nid);
        put(depth, "},", nid);
        continue;
      }
      for (const g of groups) {
        const its = x.items.filter(
          (it) => it.group === g && n.has(K.item(u.index, nid, it.path)),
        );
        if (!its.length) continue;
        const array = its[0].path.includes("[");
        const body = its.map((it) => val(it.raw)).join(", ");
        put(depth + 1, `${key(g)}${array ? `[${body}]` : body},`, nid);
      }
      if (x.children.some((ch) => n.has(K.node(u.index, ch)))) {
        put(depth + 1, `${key("children")}[`, nid);
        walk(x.children, depth + 2);
        put(depth + 1, "]", nid);
      }
      put(depth, "},", nid);
    }
  };
  walk(u.roots, 0);
  return `<div class="json">${lines.join("")}</div>`;
}

const set = (names: string[]): string =>
  names.length
    ? names.map((x) => `<span class="rd">${esc(x)}</span>`).join("")
    : `<span class="nul">∅</span>`;

/** reads(node) = own ∪ children − loop variables */
function readsForm(n: Now, u: Unit, node: NodeInfo): string {
  const own = node.reads.filter((r) => readSources(u, node, r).items.length);
  const below = [
    ...new Set(node.children.flatMap((k) => u.nodes.get(k)!.reads)),
  ];
  const local =
    node.node.type === "for"
      ? [node.node.item, node.node.index].filter(
          (x): x is string => x !== null && below.includes(x),
        )
      : [];
  return `<div class="form"><div class="fh"><span class="j-h">nodeDeps</span>(<b>${esc(nameOf(node.node))}</b>)<span class="nid">#${node.nid}</span></div>
<div class="fr is-filled"><span class="fk">its own expressions</span><span class="ft">first names</span><span class="blank">${set(own)}</span></div>
<div class="fr is-filled"><span class="fk">+ its children</span><span class="ft">${node.children.length}</span><span class="blank">${set(below)}</span></div>
${node.node.type === "for" ? `<div class="fr is-filled"><span class="fk">− made by the loop</span><span class="ft">item, index</span><span class="blank">${set(local)}</span></div>` : ""}
<div class="fr is-filled is-sum"><span class="fk">= reads</span><span class="ft">Set</span><span class="blank">${node.reads.length ? node.reads.map((r) => `<span class="rd is-on" data-k="g:${node.nid}:${esc(r)}" data-from="${K.read(u.index, node.nid, r)}">${esc(r)}</span>`).join("") : `<span class="rd rd-none">static</span>`}</span></div></div>`;
}

/** The code of the step twice: with blanks, then with the data in them. */
function codeForm(n: Now, u: Unit): string {
  const own = new Set(n.step.focus);
  const ls = u.code.filter((l) => own.has(K.code(u.index, l.i)));
  if (!ls.length) return "";
  const node = n.step.nid === null ? null : u.nodes.get(n.step.nid)!;
  const cut = Math.min(
    ...ls.map((l) => l.text.length - l.text.trimStart().length),
  );
  const max = 14;
  const row = (l: (typeof ls)[number], html: string): string =>
    `<div class="cl" style="--in:${l.text.length - l.text.trimStart().length - cut}"><span class="gt"></span><span class="tx">${html}</span></div>`;
  const blanks = ls.slice(0, max).map((l) => row(l, blankOf(u, l)));
  const filled = ls.slice(0, max).map((l) => row(l, codeText(n, u, l)));
  const more =
    ls.length > max
      ? `<div class="none">and ${ls.length - max} more lines, on the right</div>`
      : "";
  if (!blanks.some((b) => b.includes('class="gap ')))
    return `<h4>No blanks in this part: it is the same for every ${node ? esc(node.node.type) : "template"}</h4><div class="code big">${filled.join("")}</div>${more}`;
  return `${node ? `<h4>The form, from <code>${esc(n.step.by.split("· ").pop() ?? "")}</code></h4><div class="code mold">${blanks.join("")}</div><h4>The form with the data of ${esc(nameOf(node.node))} in it</h4>` : ""}<div class="code big">${filled.join("")}</div>${more}`;
}

/** A code line with each piece made from data shown as a named blank. */
function blankOf(u: Unit, l: CodeLine): string {
  const text = l.text.trimStart();
  const side = /^const (prev|next)/.exec(text)?.[1];
  let out = "";
  let pos = 0;
  for (const m of marksOf(u, l)) {
    const label =
      m.kind === "reads"
        ? "reads: prev !== next"
        : m.kind === "expr" && side
          ? `${m.field} of ${side}`
          : m.field;
    out += `${esc(text.slice(pos, m.from))}<span class="gap g-${m.kind}">${esc(label)}</span>`;
    pos = m.to;
  }
  return out + esc(text.slice(pos));
}

/** What the running lines compare: both values next to each other. */
function runForm(n: Now, u: Unit): string {
  const s = n.scene!;
  const list = listHtml(n);
  const ref = (i: number): string => `${u.index}:${i}`;
  const ls = u.code.filter((l) => s.at.includes(ref(l.i)));
  const guard = ls.find((l) => l.group === "guard");
  const node = guard && guard.owner !== null ? u.nodes.get(guard.owner)! : null;
  const rows: string[] = [];
  const brief = (v: unknown): string => {
    const text = compact(v);
    return text.length > 64 ? `${text.slice(0, 63)}…` : text;
  };
  const row = (what: string, a: string, b: string, same: boolean): void => {
    rows.push(
      `<tr class="${same ? "is-same" : "is-diff"}"><th>${esc(what)}</th><td>${esc(a)}</td><td>${esc(b)}</td><td class="eq">${same ? "===" : "!=="}</td></tr>`,
    );
  };
  const named = (name: string): unknown => {
    const hit = Object.entries(s.values).find(
      ([k, v]) => k.startsWith(`${u.index}:`) && v.name === name,
    );
    return hit?.[1].value;
  };
  if (guard && node) {
    const input = s.inputs[u.index] as {
      prev: Record<string, unknown>;
      next: Record<string, unknown>;
    };
    for (const r of node.reads) {
      const cap = r[0].toUpperCase() + r.slice(1);
      const local = named(`prev${cap}`) !== undefined || !(r in input.next);
      const a = local ? named(`prev${cap}`) : input.prev[r];
      const b = local ? named(`next${cap}`) : input.next[r];
      const same = local
        ? s.tests[ref(guard.i)] === false
        : input.prev[r] === input.next[r];
      row(r, brief(a), brief(b), same);
    }
  }
  const vals = ls
    .map((l) => ({ l, v: s.values[ref(l.i)] }))
    .filter((x) => x.v && /^prev/.test(x.v.name));
  for (const { v } of vals) {
    const other = ls
      .map((x) => s.values[ref(x.i)])
      .find((x) => x && x.name === v.name.replace(/^prev/, "next"));
    if (other && !guard)
      row(
        v.name.slice(4),
        brief(v.value),
        brief(other.value),
        show(v.value) === show(other.value),
      );
  }
  const table = rows.length
    ? `<table class="cmp"><thead><tr><th></th><th>prev</th><th>next</th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table>`
    : "";
  const code = ls.length
    ? `<h4>The lines that run now</h4>${codeHtml(n, u, { only: (l) => s.at.includes(ref(l.i)), trim: true, values: false })}`
    : "";
  return s.applied
    ? domHtml(n)
    : `${list}${table}${code}` ||
        `<div class="none">diff(prev, next) is about to run</div>`;
}

/** Two forms to fill in: first the type of a node, then its update code. */
export function forms(n: Now): string {
  const u = n.unit;
  const line = u.lines.find((l) => l.no === n.step.line);
  const focusNodes = n.step.focus
    .filter((k) => k.startsWith(`n:${u.index}:`))
    .map((k) => u.nodes.get(Number(k.split(":")[2]))!);
  let left: string;
  let mid: string;
  let right: string;
  if (n.parsing) {
    const chunks = line?.chunks ?? [];
    left =
      panel(
        "Template",
        "the line being read",
        eachUnit(n, (x) => sourceHtml(n, x)),
        "c-src short",
      ) +
      panel(
        "What goes in",
        "chunks, and tokens of expressions",
        `<div class="stack">${chunks
          .map(
            (ch) =>
              `<div class="pair">${chunkHtml(n, u, ch)}${tokensHtml(n, u, ch, false)}</div>`,
          )
          .join("")}</div>`,
        "c-chunks",
      );
    const own = line
      ? inOrder(u).filter((x) => line.chunks.some((ch) => ch.nid === x.nid))
      : focusNodes;
    mid = panel(
      "The form",
      "the type of a node, in template/ast.ts",
      own
        .filter((x) => n.has(K.node(u.index, x.nid)))
        .map((x) => typeForm(n, u, x))
        .join("") || `<div class="none">an import fills no form</div>`,
      "c-form",
    );
    right = panel(
      "What comes out",
      "TemplateAst so far, empty fields left out",
      eachUnit(n, (x) => printed(n, x)),
      "c-json",
    );
  } else if (n.phase === "reads") {
    left = panel(
      "Data",
      "expressions and children",
      eachUnit(n, (x) =>
        inOrder(x)
          .map((y) => cardHtml(n, x, y))
          .join(""),
      ),
      "c-data",
    );
    mid = panel(
      "The form",
      "one set per node",
      (focusNodes.length ? focusNodes : inOrder(u))
        .map((x) => readsForm(n, u, x))
        .join(""),
      "c-form",
    );
    right = panel(
      "Template",
      "where the names stand",
      eachUnit(n, (x) => sourceHtml(n, x)),
      "c-src",
    );
  } else if (n.phase === "code") {
    const own = n.step.nid === null ? focusNodes : [u.nodes.get(n.step.nid)!];
    left = panel(
      "What goes in",
      "the data of the node",
      (own.length ? own : inOrder(u)).map((x) => cardHtml(n, u, x)).join(""),
      "c-data",
    );
    mid = panel(
      "The form",
      "the generator has one for every kind of node",
      codeForm(n, u) ||
        `<div class="none">${n.step.id === "nothing" ? "static: no form is used" : "nothing to fill in here"}</div>`,
      "c-form",
    );
    right = panel(
      "What comes out",
      n.step.id === "render" ? "render(state)" : "diff(prev, next), so far",
      eachUnit(n, (x) =>
        codeHtml(n, x, { fn: n.step.id === "render" ? "render" : "diff" }),
      ),
      "c-code",
    );
  } else {
    left = panel("What goes in", n.scene?.label ?? "", stateHtml(n), "c-state");
    mid = panel(
      n.scene?.applied ? "DOM" : "The form with values",
      n.scene?.applied ? "after the patches" : "both sides of every comparison",
      runForm(n, u),
      "c-form",
    );
    right = panel("What comes out", "patches", patchesHtml(n), "c-patches");
  }
  return `<div class="forms ph-${n.phase}"><div class="col2">${left}</div>${mid}${right}</div>`;
}
