import {
  domHtml,
  listHtml,
  Now,
  patchesHtml,
  readsHtml,
  runClass,
  short,
  tokensHtml,
} from "../parts.ts";
import { esc, K, nameOf } from "../tour.ts";
import {
  exprText,
  type Item,
  type NodeInfo,
  rootOf,
  type Unit,
} from "../unit.ts";
import { panel, wire } from "./common.ts";

/** A place of `diff` that can make a patch. */
interface Site {
  key: string;
  label: string;
  nid: number;
  group: string;
  items: string[];
  born: boolean;
  fresh: boolean;
}

function sitesOf(n: Now, u: Unit, node: NodeInfo): Site[] {
  const lines = u.code.filter((l) => l.fn === "diff" && l.owner === node.nid);
  const site = (group: string, label: string, items: string[]): Site[] => {
    const own = lines.filter((l) => l.group === group);
    if (!own.length) return [];
    const key = K.code(u.index, own[0].i);
    return [
      {
        key: `w:${u.index}:${node.nid}:${group}`,
        label,
        nid: node.nid,
        group,
        items,
        born: n.has(key),
        fresh: n.fresh(key),
      },
    ];
  };
  const dynamic = node.items.filter((it) => it.exprs.length);
  const id = `#${node.nid}`;
  switch (node.node.type) {
    case "text":
      return site(
        "text",
        `text ${id}`,
        dynamic.map((it) => it.path),
      );
    case "element":
      return [
        ...dynamic.flatMap((it) =>
          it.group === "toggles"
            ? []
            : site(
                it.path,
                it.kind === "event"
                  ? `handler ${id} ${it.label}`
                  : `attr ${id} ${it.label}`,
                [it.path],
              ),
        ),
        ...site(
          "class",
          `attr ${id} class`,
          dynamic
            .filter((it) => it.group === "toggles" || it.label === "class")
            .map((it) => it.path),
        ),
      ];
    case "if":
      return site(
        "swap",
        `clear + insert ${id}`,
        dynamic.map((it) => it.path),
      );
    case "for":
      return site(
        "call",
        `remove, insert, move ${id}`,
        dynamic.map((it) => it.path),
      );
    default:
      return [];
  }
}

/** State on the left, patches on the right, and the wires between them. */
export function wires(n: Now): string {
  const out: string[] = [];
  const scene = n.scene;
  const changed = new Set(scene?.changed ?? []);
  const changedProps = (unit: number): Set<string> => {
    const i = scene?.inputs[unit];
    if (!i) return new Set();
    const a = i.prev as Record<string, unknown>;
    const b = i.next as Record<string, unknown>;
    return new Set(
      Object.keys({ ...a, ...b }).filter((k) => a?.[k] !== b?.[k]),
    );
  };

  const sources = new Map<string, Set<string>>();
  for (const u of n.t.units) sources.set(String(u.index), new Set());

  /** Where a name of an expression comes from: a loop, the props, the state. */
  const sourceKey = (u: Unit, node: NodeInfo, name: string): string => {
    let up = node.parent;
    let from: NodeInfo | null = null;
    while (up !== null) {
      const p = u.nodes.get(up)!;
      if (
        p.node.type === "for" &&
        (p.node.item === name || p.node.index === name)
      ) {
        from = p;
        break;
      }
      up = p.parent;
    }
    // the key of a loop reads the item the same loop makes
    if (!from && node.node.type === "for" && node.node.item === name)
      from = node;
    if (from) return K.item(u.index, from.nid, "item");
    sources.get(String(u.index))!.add(name);
    return u.index === n.t.main.index ? `v:${name}` : `prop:${u.index}:${name}`;
  };

  const live = (u: Unit, node: NodeInfo, name: string): boolean => {
    if (!scene || scene.applied) return false;
    const as = scene.nodes[`${u.index}:${node.nid}`];
    const set = u.index === n.t.main.index ? changed : changedProps(u.index);
    return as
      ? as !== "skip" &&
          (set.has(name) ||
            !u.roots.some((r) => u.nodes.get(r)!.reads.includes(name)))
      : set.has(name);
  };

  const item = (u: Unit, node: NodeInfo, it: Item): string => {
    const key = K.item(u.index, node.nid, it.path);
    if (!n.has(key)) return "";
    if (!it.exprs.length) {
      if (it.path === "tag" || it.path === "component" || it.path === "name")
        return "";
      const text =
        it.kind === "event"
          ? `@${it.label}`
          : it.group === "classes"
            ? `.${it.raw}`
            : it.group === "parts"
              ? short(it.raw, 24)
              : it.group === "branches"
                ? "else"
                : it.label || String(it.raw);
      return `<span class="st" data-k="${esc(key)}">${esc(text)}</span>`;
    }
    for (const e of it.exprs) {
      const name = rootOf(e);
      if (!name) continue;
      const on = live(u, node, name);
      const from = sourceKey(u, node, name);
      if (from === key) continue;
      out.push(
        wire(
          from,
          key,
          `w-dep${n.fresh(key) ? " is-new" : ""}${on ? " is-live" : scene && !scene.applied ? " is-dim" : ""}`,
          from.startsWith("prop:") ? "v" : "h",
        ).replace("<i ", `<i data-root="${esc(name)}" `),
      );
    }
    const label = it.kind === "event" ? `@${it.label}` : it.label;
    return `<span class="sock${n.on(key)}" data-flip data-n="${u.index}:${node.nid}" data-f="${esc(it.path)}" data-k="${esc(key)}" data-from="${it.chunks.map((id) => `${K.token(u.index, id, 0, 0)} ${K.chunk(u.index, id)} ${K.src(u.index, id)}`).join(" ")}">${label ? `<em>${esc(label)}</em>` : ""}${esc(it.exprs.map(exprText).join(", "))}</span>`;
  };

  const sites: string[] = [];
  const box = (u: Unit, nid: number): string => {
    const key = K.node(u.index, nid);
    if (!n.has(key)) return "";
    const node = u.nodes.get(nid)!;
    const its = node.items.map((it) => item(u, node, it)).join("");
    const guard = u.code.find(
      (l) =>
        l.fn === "diff" &&
        l.owner === nid &&
        l.group === "guard" &&
        l.text.includes("if ("),
    );
    const armed = guard !== undefined && n.has(K.code(u.index, guard.i));
    const reads = readsHtml(n, u, node);
    const state = scene?.nodes[`${u.index}:${nid}`];
    const lamp = armed
      ? `<span class="gate${state && !scene?.applied ? ` g-${state}` : ""}" title="${esc(guard.text.trim())}">${state && !scene?.applied ? (state === "skip" ? "closed" : "open") : "guard"}</span>`
      : "";
    for (const s of sitesOf(n, u, node)) {
      if (!s.born) continue;
      const fired = scene?.patches.filter((f) => {
        const g = u.code[f.i]?.group;
        return (
          f.unit === u.index &&
          f.nid === nid &&
          (g === s.group ||
            (s.group === "call" && ["insert", "remove", "move"].includes(g)))
        );
      });
      const on = fired?.length ? " is-fired" : "";
      sites.push(
        `<span class="site${on}${s.fresh ? " is-new is-on" : ""}" data-flip data-n="${u.index}:${nid}" data-f="${esc(s.group)}" data-k="${esc(s.key)}">${u.index === n.t.main.index ? "" : `<em>${esc(u.name.replace(".pavlus", ""))}</em>`}${esc(s.label)}</span>`,
      );
      for (const p of s.items)
        out.push(
          wire(
            K.item(u.index, nid, p),
            s.key,
            `w-out${s.fresh ? " is-new" : ""}${on ? " is-live" : scene && !scene.applied ? " is-dim" : ""}`,
          ),
        );
    }
    const line = u.lines[node.line - 1];
    const tray =
      n.parsing && n.step.unit === u.index && n.step.line === node.line
        ? line.chunks
            .filter((ch) => ch.nid === nid && ch.exprs.length)
            .map((ch) => {
              const it = node.items.find((x) => x.chunks.includes(ch.id));
              return it && n.has(K.item(u.index, nid, it.path))
                ? ""
                : tokensHtml(n, u, ch, false);
            })
            .join("")
        : "";
    const kids = node.children.map((k) => box(u, k)).join("");
    const child =
      node.node.type === "embed" && node.node.component !== null
        ? n.t.units[u.children[node.node.component]]
        : null;
    if (child)
      for (const it of node.items.filter(
        (x) => x.group === "props" && x.label,
      )) {
        if (!n.has(K.item(u.index, nid, it.path))) continue;
        out.push(
          wire(
            K.item(u.index, nid, it.path),
            `prop:${child.index}:${it.label}`,
            `w-prop${scene && !scene.applied ? (changedProps(child.index).has(it.label) ? " is-live" : " is-dim") : ""}`,
            "v",
          ),
        );
      }
    return `<div class="box ty-${node.node.type}${n.on(key)}${n.step.unit === u.index && n.step.nid === nid ? " is-here" : ""}${runClass(n, u, nid)}" data-flip data-n="${u.index}:${nid}" data-k="${esc(key)}"><div class="bh"><b>${esc(nameOf(node.node))}</b><span class="nid">#${nid}</span>${its}${tray}${lamp}</div>${reads ? `<div class="br"><em>reads</em>${reads}</div>` : ""}${kids}</div>`;
  };

  const boxes = [...n.t.units].reverse().map((u) => {
    const body = u.roots.map((r) => box(u, r)).join("");
    if (!body) return "";
    if (u.index === n.t.main.index)
      return n.t.units.length > 1
        ? `<section class="file"><h4>${esc(u.name)}</h4>${body}</section>`
        : body;
    const props = [...sources.get(String(u.index))!]
      .map(
        (p) =>
          `<span class="prop${changedProps(u.index).has(p) && !scene?.applied ? " is-changed" : ""}" data-k="prop:${u.index}:${esc(p)}">${esc(p)}</span>`,
      )
      .join("");
    return `<section class="file"><h4>${esc(u.name)}</h4><div class="props"><em>props</em>${props}</div>${body}</section>`;
  });
  const state = scene?.next ?? n.t.lesson.state;
  const used = sources.get(String(n.t.main.index))!;
  const roots = Object.keys({ ...n.t.lesson.state, ...state })
    .filter((k) => used.has(k) || scene)
    .map((k) => {
      const is = changed.has(k);
      return `<button type="button" class="root${is ? " is-changed" : ""}${used.has(k) ? "" : " is-unused"}" data-dep="${esc(k)}" data-probe="${esc(k)}" data-flip data-k="v:${esc(k)}"><b>${esc(k)}</b>${is && scene ? `<span class="old"><i>was</i>${esc(short(scene.prev[k], 26))}</span>` : ""}<span>${is && scene ? "<i>now</i>" : ""}${esc(short((state as Record<string, unknown>)[k], 26))}</span></button>`;
    })
    .join("");
  return `<div class="wired">${panel("State", "press a field: who depends on it?", roots || `<div class="none">no name was read yet</div>`, "c-state")}${panel("Template", "a frame is a node with all its children", boxes.join("") || `<div class="none">no node yet</div>`, "c-boxes")}<div class="col2">${panel("Places that can change", "one patch each", sites.join("") || `<div class="none">no update code yet</div>`, "c-sites")}${
    n.phase === "run"
      ? panel(
          "Patches",
          "what diff returns",
          listHtml(n) + patchesHtml(n),
          "c-patches",
        ) +
        panel(
          "DOM",
          n.scene?.applied ? "after the patches" : "still the old one",
          domHtml(n),
          "c-dom",
        )
      : ""
  }</div></div>${out.join("")}`;
}
