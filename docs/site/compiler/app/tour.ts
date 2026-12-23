/**
 * The steps of a lesson: what the compiler does, one thing at a time.
 *
 * A step does not hold a picture. Everything on the page (a chunk, a token, a
 * field, a code line) has a key, and `born` says at which step it appears; a
 * diagram draws what is born by now and lights up the `focus` of the step. So
 * the five diagrams can show the same step, and going back is as easy as going
 * forward.
 */
import type {
  Expr,
  Node,
} from "../../../../framework/client/src/template/ast.ts";
import type {
  Patch,
  VNode,
} from "../../../../framework/client/src/runtime/vnode.ts";
import type { CodeLine } from "./emit.ts";
import type { Lesson } from "./lessons.ts";
import { type Hit, runnable } from "./run.ts";
import type { Chunk } from "./scan.ts";
import {
  exprText,
  type Item,
  inOrder,
  type NodeInfo,
  pathOfChunk,
  readSources,
  rootOf,
  type Unit,
  unitOf,
} from "./unit.ts";

export type Phase = "split" | "tokens" | "data" | "reads" | "code" | "run";

export const PHASES: { id: Phase; title: string }[] = [
  { id: "split", title: "Split" },
  { id: "tokens", title: "Tokens" },
  { id: "data", title: "Data" },
  { id: "reads", title: "Reads" },
  { id: "code", title: "Code" },
  { id: "run", title: "Run" },
];

export interface Fired {
  patch: Patch;
  unit: number;
  i: number;
  nid: number | null;
}

/** The state of a running `diff` at one step. */
export interface Scene {
  change: number;
  label: string;
  prev: Record<string, unknown>;
  next: Record<string, unknown>;
  changed: string[];
  /** Answers of the `if`s so far, by code line (`unit:i`). */
  tests: Record<string, boolean>;
  values: Record<string, { name: string; value: unknown }>;
  /** What each template was called with: the state, or the props of a child. */
  inputs: Record<number, { prev: unknown; next: unknown }>;
  patches: Fired[];
  /** Patches that this step made. */
  fresh: number;
  /** Code lines that run in this step. */
  at: string[];
  nodes: Record<string, "open" | "skip" | "patch">;
  list: {
    prev: string[];
    next: string[];
    order: string[];
    op: { op: string; key: string; before: string | null } | null;
    done: string[];
  } | null;
  applied: boolean;
  dom: VNode[];
  /** Ids the patches name, once they are applied. */
  touched: string[];
}

export interface Step {
  id: string;
  phase: Phase;
  title: string;
  /** Explanation, HTML. */
  text: string;
  /** The main idea of the step, HTML. */
  key?: string;
  /** The function of the compiler that does it. */
  by: string;
  unit: number;
  line: number | null;
  nid: number | null;
  focus: string[];
  scene: Scene | null;
}

export interface Tour {
  lesson: Lesson;
  units: Unit[];
  /** The template the page is about; the others are its children. */
  main: Unit;
  steps: Step[];
  born: Map<string, number>;
}

/** Keys of everything that can appear, light up or fly. */
export const K = {
  line: (u: number, no: number) => `l:${u}:${no}`,
  src: (u: number, chunk: number) => `s:${u}:${chunk}`,
  chunk: (u: number, chunk: number) => `c:${u}:${chunk}`,
  token: (u: number, chunk: number, e: number, t: number) =>
    `t:${u}:${chunk}:${e}:${t}`,
  node: (u: number, nid: number) => `n:${u}:${nid}`,
  item: (u: number, nid: number | null, path: string) =>
    `f:${u}:${nid ?? "x"}:${path}`,
  read: (u: number, nid: number, dep: string) => `r:${u}:${nid}:${dep}`,
  code: (u: number, i: number) => `k:${u}:${i}`,
  patch: (change: number, j: number) => `p:${change}:${j}`,
};

export const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const c = (s: string): string => `<code>${esc(s)}</code>`;
const list = (xs: string[]): string =>
  xs.length < 2
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
export const show = (v: unknown): string =>
  v === undefined ? "undefined" : JSON.stringify(v);

/** Short name of a node, as the comments of the generated code have it. */
export function nameOf(n: Node): string {
  switch (n.type) {
    case "element":
      return `<${n.tag}>`;
    case "text":
      return "text";
    case "if":
      return n.match ? "match" : "if";
    case "for":
      return `for ${n.item}`;
    case "embed":
      return n.component ? `+${n.component}` : "+{...}";
    case "outlet":
      return "+outlet";
  }
}

/** `"user.address"`, `3`, … : the AST of an expression in one line. */
export function exprShape(e: Expr): string {
  switch (e.k) {
    case "lit":
      return `{ k: "lit", value: ${show(e.value)} }`;
    case "id":
      return `{ k: "id", name: "${e.name}" }`;
    case "member":
      return `{ k: "member", obj: ${exprShape(e.obj)}, prop: "${e.prop}" }`;
    case "index":
      return `{ k: "index", obj: ${exprShape(e.obj)}, index: ${exprShape(e.index)} }`;
  }
}

export function patchText(p: Patch): string {
  switch (p.op) {
    case "text":
      return `text ${p.id} ← ${show(p.text)}`;
    case "attr":
      return `attr ${p.id} ${p.name} ← ${show(p.value)}`;
    case "rmAttr":
      return `rmAttr ${p.id} ${p.name}`;
    case "handler":
      return `handler ${p.id} ${p.event} ← ${p.msg.id}`;
    case "insert":
      return "parent" in p
        ? `append to ${p.parent}`
        : `insert before ${p.before}`;
    case "clearChildren":
      return `clear children of ${p.id}`;
    case "clear":
      return `clear ${p.from} … ${p.to}`;
    case "remove":
      return `remove ${p.from} … ${p.to}`;
    case "move":
      return `move ${p.from} … ${p.to} ${"parent" in p ? "at end of " + p.parent : "before " + p.before}`;
  }
}

const KIND: Record<string, string> = {
  match: "<code>match</code> reads one value and selects the first equal case.",
  if: "It starts with <code>if</code>: a block with branches.",
  for: "It starts with <code>for</code>: a loop.",
  text: "It starts with <code>|</code> or <code>{</code>: only text.",
  embed: "It starts with <code>+</code>: another template goes here.",
  outlet:
    "It is <code>+outlet</code>: the page of the current route goes here.",
  element: "It starts with a name, a dot or <code>#</code>: an element.",
};

/**
 * What an update in a handler does: the parts that did not change stay the
 * same objects. The states of a lesson are written out in full, so the equal
 * parts are shared here.
 */
function share(prev: unknown, next: unknown): unknown {
  if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
  if (Array.isArray(next)) {
    const old = Array.isArray(prev) ? prev : [];
    return next.map(
      (x) => old.find((o) => JSON.stringify(o) === JSON.stringify(x)) ?? x,
    );
  }
  if (next && typeof next === "object" && prev && typeof prev === "object")
    return Object.fromEntries(
      Object.entries(next).map(([k, v]) => [
        k,
        share((prev as Record<string, unknown>)[k], v),
      ]),
    );
  return next;
}

export function tourOf(lesson: Lesson): Tour {
  const units: Unit[] = (lesson.children ?? []).map((child, i) =>
    unitOf(i, child.file, child.template),
  );
  const main = unitOf(
    units.length,
    lesson.file,
    lesson.template,
    Object.fromEntries((lesson.children ?? []).map((ch, i) => [ch.local, i])),
  );
  units.push(main);

  const steps: Step[] = [];
  const born = new Map<string, number>();
  const step = (
    s: Omit<Step, "key" | "scene"> & { scene?: Scene | null },
    appear: string[] = s.focus,
  ): void => {
    for (const k of appear) if (!born.has(k)) born.set(k, steps.length);
    steps.push({ ...s, scene: s.scene ?? null, key: lesson.keys[s.id] });
  };
  const everything = (u: Unit): string[] => [
    ...u.chunks.flatMap((ch) => [
      K.chunk(u.index, ch.id),
      ...tokenKeys(u, ch),
      ...fieldKeys(u, ch),
    ]),
    ...inOrder(u).flatMap((n) => [
      K.node(u.index, n.nid),
      ...n.items.map((it) => K.item(u.index, n.nid, it.path)),
      ...n.reads.map((r) => K.read(u.index, n.nid, r)),
      `${K.node(u.index, n.nid)}:reads`,
    ]),
    ...u.lines.map((l) => K.line(u.index, l.no)),
  ];
  const tokenKeys = (u: Unit, ch: Chunk): string[] =>
    ch.exprs.flatMap((e, ei) =>
      e.toks.map((_, ti) => K.token(u.index, ch.id, ei, ti)),
    );
  const fieldKeys = (u: Unit, ch: Chunk): string[] =>
    ch.nid === null
      ? [K.item(u.index, null, ch.field)]
      : [K.item(u.index, ch.nid, pathOfChunk(ch, u.nodes.get(ch.nid)!.node))];

  /* ---- children first: each template is compiled on its own */

  for (const u of units.slice(0, -1)) {
    const reads = [...new Set(u.roots.flatMap((r) => u.nodes.get(r)!.reads))];
    step(
      {
        id: `child:${u.index}`,
        phase: "data",
        title: `${u.name} is compiled first, on its own`,
        text: `A child is an ordinary template in its own file. It takes the same road, so here it is in one step: ${plural(u.chunks.length, "chunk")}, ${plural(u.nodes.size, "node")}, and it reads ${list(reads.map(c)) || "nothing"}. Those names are its <b>props</b>.`,
        by: "compiler/mod.ts · compileTemplate()",
        unit: u.index,
        line: null,
        nid: null,
        focus: [...u.nodes.keys()].map((n) => K.node(u.index, n)),
      },
      everything(u),
    );
    step(
      {
        id: `child:${u.index}:code`,
        phase: "code",
        title: `${u.name} gets its own render and diff`,
        text: `The module exports two pure functions. The parent will not look inside them, it will only <b>call</b> them.`,
        by: "compiler/codegen.ts · generate()",
        unit: u.index,
        line: null,
        nid: null,
        focus: u.code
          .filter((l) => l.fn === "diff")
          .map((l) => K.code(u.index, l.i)),
      },
      u.code.map((l) => K.code(u.index, l.i)),
    );
  }

  /* ---- parse: line by line */

  const u = main;
  const at = u.index;
  const info = (nid: number): NodeInfo => u.nodes.get(nid)!;
  for (const line of u.lines) {
    if (line.kind === "blank" || line.kind === "comment") continue;
    const nids = [...new Set(line.chunks.map((ch) => ch.nid))].filter(
      (n): n is number => n !== null,
    );
    const fine = lesson.fine.includes(line.no);
    const nodeKeys = nids.map((n) => K.node(at, n));
    const chunkKeys = line.chunks.map((ch) => K.chunk(at, ch.id));
    const own = line.nid === null ? null : info(line.nid);
    const parent = own?.parent ?? null;
    const base = { unit: at, line: line.no, nid: line.nid };

    if (line.kind === "import") {
      step(
        {
          ...base,
          id: `split:${line.no}`,
          phase: "split",
          title: `Line ${line.no}: an import`,
          text: `Import lines make no node. The parser remembers the local name ${c(u.ast.imports[0].local)}, so that ${c(`+${u.ast.imports[0].local}`)} below is allowed.`,
          by: "template/parser.ts · parse()",
          focus: [K.line(at, line.no), ...chunkKeys],
        },
        [
          K.line(at, line.no),
          ...chunkKeys,
          ...line.chunks.flatMap((ch) => fieldKeys(u, ch)),
        ],
      );
      continue;
    }

    const place =
      line.kind === "case"
        ? line.chunks[0].text === "_"
          ? "The <code>_</code> branch renders when no earlier case matched."
          : "This case belongs to the enclosing <code>match</code>. Its children render when the values are equal."
        : line.kind === "else"
          ? `The indentation is the same as that of <code>if</code>, and the line starts with <code>else</code>. So it continues the <code>if</code> node.`
          : `${KIND[line.kind]} ${
              parent === null
                ? "There is no indentation, so the node goes to the <b>root</b>."
                : `It is indented by ${plural(line.indent, "space")}, deeper than ${c(nameOf(info(parent).node))}, so it becomes its <b>child</b>.`
            }`;
    const textToo =
      line.kind === "element" && nids.length > 1
        ? " The text after the tag is a second node, a child of the first."
        : "";
    step(
      {
        ...base,
        id: `split:${line.no}`,
        phase: "split",
        title: `Line ${line.no}: ${plural(line.chunks.length, "chunk")}`,
        text: `${place}${textToo}`,
        by:
          line.kind === "element"
            ? "template/parser.ts · Builder.element()"
            : line.kind === "embed"
              ? "template/parser.ts · Builder.embed()"
              : "template/parser.ts · parse()",
        focus: [K.line(at, line.no), ...chunkKeys, ...nodeKeys],
      },
      [
        K.line(at, line.no),
        ...chunkKeys,
        ...nodeKeys,
        // fields no chunk fills: the default tag, the default instance name
        ...nids.flatMap((n) =>
          info(n)
            .items.filter((it) => it.chunks.length === 0)
            .map((it) => K.item(at, n, it.path)),
        ),
      ],
    );

    const still = line.chunks.filter((ch) => ch.exprs.length === 0);
    const moving = line.chunks.filter((ch) => ch.exprs.length > 0);
    if (!fine) {
      const toks = moving.flatMap((ch) => tokenKeys(u, ch));
      step(
        {
          ...base,
          id: `line:${line.no}`,
          phase: "data",
          title: `Line ${line.no}: from chunks to data`,
          text: moving.length
            ? `Static chunks go into their fields as they are. ${list(moving.flatMap((ch) => ch.exprs.map((e) => c(e.src))))} ${moving.length > 1 ? "are" : "is"} split into tokens and stored as a small tree.`
            : `All chunks are static, so they go into their fields as they are.`,
          by: "template/parser.ts + template/expr.ts",
          focus: line.chunks.flatMap((ch) => fieldKeys(u, ch)),
        },
        [...toks, ...line.chunks.flatMap((ch) => fieldKeys(u, ch))],
      );
      continue;
    }
    if (still.length)
      step({
        ...base,
        id: `static:${line.no}`,
        phase: "data",
        title: `Line ${line.no}: static chunks are stored as they are`,
        text: describeStill(u, still),
        by: "template/parser.ts · Builder",
        focus: still.flatMap((ch) => fieldKeys(u, ch)),
      });
    for (const ch of moving) {
      const src = ch.exprs.map((e) => c(e.src));
      const node = info(ch.nid!);
      const path = pathOfChunk(ch, node.node);
      const it = node.items.find((x) => x.path === path)!;
      const isEvent = it.kind === "event";
      step({
        ...base,
        nid: ch.nid,
        id: `tokens:${line.no}:${path}`,
        phase: "tokens",
        title: `Tokens of ${ch.exprs.map((e) => e.src).join(", ")}`,
        text: `${describeTokens(ch, isEvent)}`,
        by: "template/expr.ts · tokenize()",
        focus: tokenKeys(u, ch),
      });
      step({
        ...base,
        nid: ch.nid,
        id: `data:${line.no}:${path}`,
        phase: "data",
        title: `${src.length > 1 ? "Expressions" : "An expression"} → ${path}`,
        text: describeItem(u, node, it),
        by: isEvent
          ? "template/expr.ts · parseEvent()"
          : "template/expr.ts · parseExpr()",
        focus: fieldKeys(u, ch),
      });
    }
  }

  /* ---- reads: from the leaves up */

  const all = inOrder(u);
  const readKeys = (n: NodeInfo): string[] =>
    n.reads.map((r) => K.read(at, n.nid, r));
  if (lesson.climb) {
    const order: NodeInfo[] = [];
    const visit = (nid: number): void => {
      info(nid).children.forEach(visit);
      order.push(info(nid));
    };
    u.roots.forEach(visit);
    // a text whose element reads the same is shown together with it
    let waiting: NodeInfo[] = [];
    for (const n of order) {
      if (n.node.type === "text" && n.parent !== null) {
        waiting.push(n);
        continue;
      }
      const group = [...waiting, n];
      waiting = [];
      step(
        {
          id: `reads:${n.nid}`,
          phase: "reads",
          title: `${nameOf(n.node)} reads ${n.reads.join(", ") || "nothing"}`,
          text: describeReads(u, n),
          by: "compiler/analyze.ts · nodeDeps()",
          unit: at,
          line: n.line,
          nid: n.nid,
          focus: [K.node(at, n.nid), ...group.flatMap(readKeys)],
        },
        group.flatMap((g) => [...readKeys(g), `${K.node(at, g.nid)}:reads`]),
      );
    }
    for (const n of waiting)
      for (const k of [...readKeys(n), `${K.node(at, n.nid)}:reads`])
        if (!born.has(k)) born.set(k, steps.length - 1);
  } else {
    const dynamic = all.filter((n) => n.reads.length);
    const names = [...new Set(all.flatMap((n) => n.reads))];
    step(
      {
        id: "reads:all",
        phase: "reads",
        title: names.length
          ? `The template reads ${names.join(", ")}`
          : "The template reads nothing",
        text: names.length
          ? `For each node the compiler collects the <b>first name</b> of every expression in it and below it. ${list(dynamic.map((n) => `${c(nameOf(n.node))} reads ${list(n.reads.map(c))}`))}.`
          : `There is not one expression here, so the set of every node is empty.`,
        by: "compiler/analyze.ts · nodeDeps()",
        unit: at,
        line: null,
        nid: null,
        focus: dynamic.flatMap((n) => [K.node(at, n.nid), ...readKeys(n)]),
      },
      all.flatMap((n) => [...readKeys(n), `${K.node(at, n.nid)}:reads`]),
    );
  }

  /* ---- code */

  const codeKeys = (ls: CodeLine[]): string[] => ls.map((l) => K.code(at, l.i));
  const diff = u.code.filter((l) => l.fn === "diff" && l.text);
  step(
    {
      id: "render",
      phase: "code",
      title: "First function: render(state)",
      text: `It walks over the data and writes one <code>push</code> per node. It is called once, to make the first DOM. Nodes that can change get an <code>id</code> made of their number. From here on we follow the second function.`,
      by: "compiler/emit/render.ts · RenderEmitter",
      unit: at,
      line: null,
      nid: null,
      focus: [],
    },
    codeKeys(u.code.filter((l) => l.fn !== "diff")),
  );
  step({
    id: "shell",
    phase: "code",
    title: "Second function: diff(prev, next)",
    text: `An empty frame: the old state, the new state, an array for the changes. The same state object on both sides means there is nothing to do.`,
    by: "compiler/codegen.ts · Codegen.generate()",
    unit: at,
    line: null,
    nid: null,
    focus: codeKeys(diff.filter((l) => l.group === "shell")),
  });
  const idle = all.filter((n) => n.reads.length === 0);
  if (idle.length)
    step({
      id: "nothing",
      phase: "code",
      title:
        idle.length === all.length
          ? "No node reads the state: diff stays empty"
          : `${plural(idle.length, "static node")}: nothing to write`,
      text: `<code>diffNode()</code> starts with <code>if (deps.size === 0) return</code>. ${list([...new Set(idle.map((n) => c(nameOf(n.node))))])} ${idle.length > 1 ? "read" : "reads"} nothing, so no line is written for ${idle.length > 1 ? "them" : "it"}.`,
      by: "compiler/emit/diff.ts · diffNode()",
      unit: at,
      line: null,
      nid: null,
      focus: idle.map((n) => K.node(at, n.nid)),
    });
  const owners = [...new Set(diff.map((l) => l.owner))].filter(
    (n): n is number => n !== null,
  );
  for (const nid of owners) {
    const n = info(nid);
    const mine = diff.filter((l) => l.owner === nid);
    const groups = [...new Set(mine.map((l) => l.group))];
    const base = {
      phase: "code" as Phase,
      unit: at,
      line: n.line,
      nid,
    };
    if (!lesson.slow) {
      const guarded = groups.includes("guard");
      step({
        ...base,
        id: `code:${nid}`,
        title: `Update code of ${nameOf(n.node)}${guarded ? "" : " (no guard)"}`,
        text: [
          guarded
            ? describeGroup(u, n, "guard")
            : `It reads the same as its parent, and the parent's guard already covers it.`,
          ...groups
            .filter((g) => g !== "guard")
            .slice(0, 2)
            .map((g) => describeGroup(u, n, g)),
        ].join(" "),
        by: emitterOf(n.node),
        focus: codeKeys(mine),
      });
      continue;
    }
    for (const g of groups)
      step({
        ...base,
        id: `code:${nid}:${g}`,
        title: titleOfGroup(n, g),
        text: describeGroup(u, n, g),
        by:
          g === "guard"
            ? "compiler/emit/diff.ts · diffNode()"
            : emitterOf(n.node),
        focus: codeKeys(mine.filter((l) => l.group === g)),
      });
  }

  /* ---- run */

  const app = runnable(units);
  let state = lesson.state;
  lesson.changes.forEach((change, j) => {
    const next = share(state, change.next) as Record<string, unknown>;
    runSteps(units, main, app, state, { ...change, next }, j, step);
    state = next;
  });

  return { lesson, units, main, steps, born };
}

function runSteps(
  units: Unit[],
  main: Unit,
  app: ReturnType<typeof runnable>,
  prev: Record<string, unknown>,
  change: Lesson["changes"][number],
  j: number,
  step: (s: Omit<Step, "key" | "scene"> & { scene: Scene }) => void,
): void {
  const next = change.next;
  const { patches, hits } = app.diff(prev, next);
  const names = [...new Set([...Object.keys(prev), ...Object.keys(next)])];
  const changed = names.filter((k) => prev[k] !== next[k]);
  const domPrev = app.render(prev);
  const domNext = app.render(next);
  let scene: Scene = {
    change: j,
    label: change.label,
    prev,
    next,
    changed,
    tests: {},
    values: {},
    inputs: { [main.index]: { prev, next } },
    patches: [],
    fresh: 0,
    at: [],
    nodes: {},
    list: null,
    applied: false,
    dom: domPrev,
    touched: [],
  };
  const lineOf = (unit: number, i: number): CodeLine => units[unit].code[i];
  const used = new Map<string, number>();
  const idOf = (id: string): string => {
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return n === 0 ? id : `${id}:${n + 1}`;
  };
  const push = (
    s: Pick<Step, "id" | "title" | "text" | "by"> &
      Partial<Pick<Step, "unit" | "nid" | "focus">>,
  ): void => {
    const unit = s.unit ?? main.index;
    const nid = s.nid ?? null;
    step({
      phase: "run",
      line: nid === null ? null : (units[unit].nodes.get(nid)?.line ?? null),
      focus: [],
      ...s,
      unit,
      nid,
      scene,
    });
  };

  push({
    id: `run:${j}:change`,
    title: `The state changes: ${change.label}`,
    text: `A handler returned a new state. ${list(changed.map(c))} ${changed.length === 1 ? "is another value" : "are other values"} now; everything else is the <b>same object</b> as before. The component calls <code>diff(prev, next)</code>.`,
    by: "generated code · diff()",
  });

  const play = (hs: Hit[]): void => {
    const s: Scene = {
      ...scene,
      tests: { ...scene.tests },
      values: { ...scene.values },
      inputs: { ...scene.inputs },
      patches: [...scene.patches],
      nodes: { ...scene.nodes },
      at: [],
      fresh: 0,
    };
    for (const h of hs) {
      if (h.k === "enter") s.inputs[h.unit] = { prev: h.prev, next: h.next };
      if (h.k === "enter" || h.k === "leave") continue;
      const key = `${h.unit}:${h.i}`;
      const line = lineOf(h.unit, h.i);
      // the line of an operation is the function it calls, not the call itself
      if (h.k !== "op" && !s.at.includes(key)) s.at.push(key);
      if (h.k === "test") {
        s.tests[key] = h.ok;
        if (line.group === "guard" && line.owner !== null)
          mark(s, units[h.unit], line.owner, h.ok ? "open" : "skip");
      } else if (h.k === "value") {
        if (h.value !== undefined)
          s.values[key] = { name: h.name, value: h.value };
      } else if (h.k === "patch") {
        s.patches.push({
          patch: h.patch,
          unit: h.unit,
          i: h.i,
          nid: line.owner,
        });
        s.fresh++;
        if (line.owner !== null) s.nodes[`${h.unit}:${line.owner}`] = "patch";
      } else if (h.k === "list")
        s.list = {
          prev: h.prev,
          next: h.next,
          order: h.prev,
          op: null,
          done: [],
        };
      else if (h.k === "op" && s.list)
        s.list = {
          ...s.list,
          order: h.order,
          op: { op: h.op, key: h.key, before: h.before },
          done: h.op === "common" ? [...s.list.done, h.key] : s.list.done,
        };
    }
    scene = s;
  };

  if (!change.fine) {
    play(hits);
    push({
      id: `run:${j}:all`,
      title: `diff runs: ${plural(patches.length, "patch", "patches")}`,
      text: `The same road, in one step. ${patches.length ? `It returns ${list(patches.map((p) => c(patchText(p))))}.` : "No guard opened, so the answer is an empty array."}`,
      by: "generated code · diff()",
    });
  } else {
    for (const seg of segmentsOf(units, main, hits)) {
      const before = scene.patches.length;
      play(seg.hits);
      const made = scene.patches.slice(before).map((p) => p.patch);
      const u = units[seg.unit];
      const n = seg.nid === null ? null : u.nodes.get(seg.nid)!;
      push({
        ...describeSegment(u, n, seg, made, scene),
        id: idOf(`run:${j}:${seg.id}`),
        unit: seg.unit,
        nid: seg.nid,
      });
    }
  }

  scene = {
    ...scene,
    applied: true,
    at: [],
    fresh: 0,
    dom: domNext,
    touched: patches.flatMap((p) =>
      p.op === "insert"
        ? p.nodes.flatMap((n) => (n.id ? [n.id] : []))
        : "id" in p
          ? [p.id]
          : p.op === "move"
            ? [p.from]
            : [],
    ),
  };
  push({
    id: `run:${j}:apply`,
    title: patches.length
      ? `${plural(patches.length, "patch", "patches")} → the DOM`
      : "No patches: the DOM is not touched",
    text: patches.length
      ? `<code>diff</code> only returned data. The DOM plugin takes each patch, finds the node by its id and makes exactly that change. Every other node stays the same object in the browser.`
      : `<code>diff</code> returned <code>[]</code>, so the DOM plugin has nothing to do.`,
    by: "plugins/dom/mod.ts · DomPlugin.update()",
  });
}

/** Marks a node, and for a closed guard everything under it. */
function mark(
  s: Scene,
  u: Unit,
  nid: number,
  as: "open" | "skip" | "patch",
): void {
  s.nodes[`${u.index}:${nid}`] = as;
  if (as === "skip")
    for (const child of u.nodes.get(nid)!.children) mark(s, u, child, as);
}

interface Segment {
  id: string;
  type: "guard" | "body" | "keys" | "op" | "enter";
  unit: number;
  nid: number | null;
  group: string;
  hits: Hit[];
}

/** Cuts the record of a run into steps: a guard, a compare, a list operation. */
function segmentsOf(units: Unit[], main: Unit, hits: Hit[]): Segment[] {
  const out: Segment[] = [];
  let cur: Segment | null = null;
  let ops = 0;
  const open = (s: Omit<Segment, "hits">): Segment => {
    cur = { ...s, hits: [] };
    out.push(cur);
    return cur;
  };
  for (const h of hits) {
    if (h.k === "leave") {
      cur = null;
      continue;
    }
    if (h.k === "enter") {
      if (h.unit !== main.index)
        open({
          id: `e:${h.unit}`,
          type: "enter",
          unit: h.unit,
          nid: null,
          group: "shell",
        }).hits.push(h);
      continue;
    }
    const line = units[h.unit].code[h.i];
    if (line.group === "shell") continue;
    if (h.k === "op") {
      open({
        id: `o:${ops++}`,
        type: "op",
        unit: h.unit,
        nid: line.owner,
        group: h.op,
      }).hits.push(h);
      continue;
    }
    if (h.k === "test" && line.group === "guard") {
      const last = cur as Segment | null;
      const inCommon =
        last?.type === "op" &&
        last.group === "common" &&
        !last.hits.some((x) => x.k === "test");
      if (inCommon) last.hits.push(h);
      else
        open({
          id: `g:${line.owner}`,
          type: "guard",
          unit: h.unit,
          nid: line.owner,
          group: "guard",
        }).hits.push(h);
      continue;
    }
    const last = cur as Segment | null;
    if (last?.type === "op" && last.nid === line.owner) {
      last.hits.push(h);
      continue;
    }
    const same =
      last?.type === "body" || last?.type === "keys"
        ? last.unit === h.unit &&
          last.nid === line.owner &&
          (last.group === line.group ||
            // picking a branch and acting on it is one thought
            (last.group === "pick" && line.group !== "guard") ||
            (last.group === "keys" && line.group === "call"))
        : false;
    const seg: Segment = same
      ? (last as Segment)
      : open({
          id: `t:${line.owner}`,
          type: line.group === "keys" ? "keys" : "body",
          unit: h.unit,
          nid: line.owner,
          group: line.group,
        });
    seg.hits.push(h);
  }
  return out.filter((s) => s.type === "enter" || s.hits.length > 0);
}

/* -------------------------------------------------------------- the words */

function emitterOf(n: Node): string {
  const fn = {
    element: "diffElement()",
    text: "diffText()",
    if: "diffIf()",
    for: "diffFor()",
    embed: "diffEmbed()",
    outlet: "diffOutlet()",
  }[n.type];
  return `compiler/emit/diff.ts · ${fn}`;
}

function describeStill(u: Unit, chunks: Chunk[]): string {
  const said = chunks.map((ch) => {
    const node = ch.nid === null ? null : u.nodes.get(ch.nid)!.node;
    const path = node ? pathOfChunk(ch, node) : ch.field;
    return ch.text.startsWith("else") && path === "type"
      ? `${c(ch.text)} → one more branch of the <code>if</code> node`
      : path === "type"
        ? `${c(ch.text)} → the node type`
        : `${c(ch.text)} → ${c(path)}`;
  });
  return `${list(said)}. There is no expression in them, so no tokens are needed.`;
}

function describeTokens(ch: Chunk, isEvent: boolean): string {
  const toks = ch.exprs[0].toks.filter((t) => t.t !== "eof");
  const names = toks.filter((t) => t.t === "id").length;
  const base = `The tokenizer walks over the characters: a letter starts a name (<code>id</code>), a digit a number, a quote a string, and everything else is punctuation (<code>p</code>). Each token keeps its type, its value and its position.`;
  if (isEvent)
    return `${base} An event value is the one place where parentheses are allowed: they hold the arguments of the message.`;
  return names === 1 && toks.length === 1
    ? `One name, one token. Each token keeps its type, its value and its position; <code>eof</code> marks the end.`
    : base;
}

function describeItem(u: Unit, n: NodeInfo, it: Item): string {
  if (it.kind === "event") {
    const e = it.raw as { msg: string; args: Expr[]; prevent: boolean };
    return `The name is the DOM event ${c(it.label)}, the message id is ${c(e.msg)}, and there ${e.args.length === 1 ? "is" : "are"} ${e.args.length ? plural(e.args.length, "argument") : "no arguments"}.${e.prevent ? " The suffix <code>.prevent</code> became a flag." : ""}${e.args.length ? "" : " Nothing in it comes from the state, so it can never change."}`;
  }
  if (it.exprs.length === 0) return `${c(it.path)} is stored.`;
  const e = it.exprs[0];
  const shape = `${c(exprText(e))} is stored as ${c(exprShape(e))}.`;
  if (n.node.type === "for" && it.path === "of")
    return `${shape} This is the list the loop goes over.`;
  if (n.node.type === "for" && it.path === "key")
    return `${shape} It will be read from each item to give the item a name of its own.`;
  if (it.group === "toggles")
    return `${shape} If its value is truthy, the class ${c(it.label)} is on.`;
  if (it.group === "branches") return `${shape} It is the test of this branch.`;
  if (it.group === "props")
    return `${shape} It becomes the prop ${c(it.label)} of the child.`;
  if ((it.value?.length ?? 0) > 1)
    return `The value is mixed: ${list(it.value!.map((p) => (typeof p === "string" ? c(show(p)) : c(exprText(p)))))}. It is an array of parts, strings and expressions in turn.`;
  if (e.k === "member")
    return `${shape} Read it from the inside out: start at ${c(rootOf(e) ?? "")}, then take the property.`;
  return `${shape} The parser does not compute anything, it only writes down <b>where to look</b>.`;
}

function describeReads(u: Unit, n: NodeInfo): string {
  if (n.reads.length === 0)
    return `No expression in it or below it. The set is empty, so ${c(nameOf(n.node))} is <b>static</b>.`;
  if (n.node.type === "for") {
    const inner = [
      ...new Set(n.children.flatMap((k) => u.nodes.get(k)!.reads)),
    ];
    const local = [n.node.item, n.node.index].filter(
      (x): x is string => x !== null && inner.includes(x),
    );
    return `Its content reads ${list(inner.map(c)) || "nothing"}. ${local.length ? `${list(local.map(c))} ${local.length > 1 ? "are" : "is"} made by the loop itself, so ${local.length > 1 ? "they are" : "it is"} taken out. ` : ""}The list ${c(exprText(n.node.of))} is added. Left: ${list(n.reads.map(c))}.`;
  }
  const own = n.reads.filter((r) => readSources(u, n, r).items.length);
  const below = n.reads.filter((r) => readSources(u, n, r).children.length);
  const up = `${list(below.map(c))} ${below.length > 1 ? "come" : "comes"} up from ${n.children.length > 1 ? "its children" : "its child"}.`;
  if (!own.length) return up;
  const mine = `Its own expressions read ${list(own.map(c))}.`;
  return below.length
    ? `${mine} ${up} The set of the node is the union of both.`
    : mine;
}

function titleOfGroup(n: NodeInfo, g: string): string {
  const name = nameOf(n.node);
  if (g === "guard") return `${name}: the guard`;
  const it = n.items.find((x) => x.path === g);
  if (it?.kind === "event") return `${name}: the ${it.label} message`;
  if (it) return `${name}: the ${it.label} attribute`;
  const titles: Record<string, string> = {
    class: `${name}: the class`,
    text: "text: compare and patch",
    pick: "if: which branch, before and now?",
    swap: "if: another branch",
    same: "if: the same branch",
    keys: "for: the keys of both lists",
    call: "for: the list algorithm is called",
    remove: "for: an item is gone",
    insert: "for: an item is new",
    move: "for: an item is in another place",
    common: "for: an item is on both sides",
    child: `${name}: call the child's diff`,
  };
  return titles[g] ?? name;
}

function describeGroup(u: Unit, n: NodeInfo, g: string): string {
  const id = c(String(n.nid));
  const it = n.items.find((x) => x.path === g);
  if (it?.kind === "event")
    return `The arguments are read on both sides. If one differs, a <code>handler</code> patch replaces the message of ${c(it.label)} on node ${id}.`;
  if (it)
    return `The value of ${c(it.label)} is computed from <code>prev</code> and from <code>next</code>. If they differ, an <code>attr</code> patch sets it on node ${id}, or <code>rmAttr</code> takes it away.`;
  switch (g) {
    case "guard": {
      const local =
        n.parent !== null && u.nodes.get(n.parent)!.node.type === "for";
      return `The reads of the node become the condition: ${list(n.reads.map(c))} → ${n.reads.length > 1 ? "comparisons joined by <code>||</code>" : "one comparison"}. ${local ? "Here it compares two item objects. " : ""}Everything about this node is written inside.`;
    }
    case "class":
      return `<code>joinClasses</code> makes one string of the static classes and the toggles that are on. It is compared and patched like any attribute.`;
    case "text":
      return `The parts of the text are joined with <code>+</code>, once for <code>prev</code> and once for <code>next</code>. If the two strings differ, one <code>text</code> patch is made for node ${id}.`;
    case "pick":
      return `The tests become a chain of <code>? :</code> that gives a number: the index of the branch that shows. It is computed for both states.`;
    case "swap":
      return `If the number changed, everything between the markers ${c(`${n.nid}s`)} and ${c(`${n.nid}e`)} is cleared, and the new branch is rendered and inserted before the end marker.`;
    case "same":
      return `If the number is the same, only the code of that branch runs. The update code of its nodes goes here.`;
    case "keys":
      return `The key identifies a row. The compiler uses the first and last elements as its boundaries. A side that can render nothing gets a comment anchor.`;
    case "call":
      return `<code>diffKeyedList</code> is a helper from the runtime. It compares the two arrays of keys and calls back one of four functions. The compiler writes those four.`;
    case "remove":
      return `One patch removes the row from its first node through its last. For a single element these are the same node.`;
    case "insert":
      return `The compiler reuses the initial rendering logic to insert the row before its next neighbor or the list’s end anchor.`;
    case "move":
      return `One patch: the item's nodes move as they are. Nothing is made again, so focus and typed text stay.`;
    case "common":
      return `The old item and the new item. The update code of the loop's content goes here, so it runs once per item.`;
    case "child": {
      const e = n.node.type === "embed" ? n.node : null;
      return `Props are made twice, from <code>prev</code> and from <code>next</code>, and given to the child's <code>diff</code>. The id prefix grows by ${c(`/${n.nid}`)} and the message prefix by ${c(`${e?.name}.`)}${e?.key ? " and the key" : ""}. The patches it returns are added to ours.`;
    }
    case "outlet":
      return `The route decides which page is here. Another page replaces it; the same page is diffed.`;
    default:
      return "";
  }
}

function describeSegment(
  u: Unit,
  n: NodeInfo | null,
  seg: Segment,
  made: Patch[],
  scene: Scene,
): Pick<Step, "title" | "text" | "by"> {
  const by = `generated code · ${u.name} · diff()`;
  const result = made.length
    ? ` Result: ${list(made.map((p) => c(patchText(p))))}.`
    : "";
  const name = n ? nameOf(n.node) : "";
  if (seg.type === "enter")
    return {
      title: `Into ${u.name}`,
      text: `The parent called the child's <code>diff</code> with two objects of props: ${propsText(seg, scene)}. The child does not know who called it.`,
      by,
    };
  if (seg.type === "guard") {
    const ok = seg.hits.some((h) => h.k === "test" && h.ok);
    const reads = list((n?.reads ?? []).map(c));
    const below = n ? countBelow(u, n) : 0;
    return ok
      ? {
          title: `${name}: the guard opens`,
          text: `It reads ${reads}, and ${(n?.reads.length ?? 0) > 1 ? "at least one of them" : "that"} is not the same value any more. Go inside.`,
          by,
        }
      : {
          title: `${name}: the guard stays closed`,
          text: `${reads} ${(n?.reads.length ?? 0) > 1 ? "are" : "is"} the same as before (<code>===</code>). The whole ${below ? `subtree (${plural(below + 1, "node")})` : "node"} is skipped.`,
          by,
        };
  }
  if (seg.type === "keys" && scene.list)
    return {
      title: "Two lists of keys",
      text: `Before: ${c(scene.list.prev.join(" ")) || "empty"}. Now: ${c(scene.list.next.join(" ")) || "empty"}. From here on the algorithm works with keys only, not with the items.`,
      by,
    };
  if (seg.type === "op") {
    const op = scene.list?.op;
    const key = c(op?.key ?? "");
    const where = op?.before ? `item ${c(op.before)}` : "the end of the list";
    const opened = seg.hits.find((h) => h.k === "test");
    const texts: Record<string, [string, string]> = {
      remove: [
        `Key ${op?.key} is gone: remove`,
        `It is in the old list and not in the new one.${result}`,
      ],
      insert: [
        `Key ${op?.key} is new: insert`,
        `Walking over the new list from its end: ${key} was not there before, so it is rendered and put before ${where}.`,
      ],
      move: [
        `Key ${op?.key} is out of place: move`,
        `After ${key} should come ${where}, and in the DOM something else does.${result}`,
      ],
      common: [
        `Key ${op?.key} is on both sides${opened && opened.k === "test" ? (opened.ok ? ": changed" : ": the same") : ""}`,
        opened?.k === "test"
          ? opened.ok
            ? `The two item objects are different, so the code of the item runs.`
            : `<code>prev</code> and <code>next</code> hold the very same object, so the whole item is skipped.`
          : `The item is compared.`,
      ],
    };
    const [title, text] = texts[seg.group];
    return { title, text, by };
  }
  const vals = seg.hits.filter(
    (h): h is Extract<Hit, { k: "value" }> => h.k === "value",
  );
  if (seg.group === "pick") {
    const num = (side: string): string =>
      show(vals.find((v) => v.name.startsWith(side))?.value);
    const before = num("prev");
    const now = num("next");
    return before === now
      ? {
          title: `if: branch ${now} again`,
          text: `The same branch shows before and after, so the code goes on inside it.`,
          by,
        }
      : {
          title: `if: branch ${before} → ${now}`,
          text: `Another branch. The old one is cleared, the new one is rendered and inserted.${result}`,
          by,
        };
  }
  if (seg.group === "child")
    return {
      title: `${name}: call the child`,
      text: `The props are made for both sides.`,
      by,
    };
  const pair = vals.filter((v) => /^(prev|next)/.test(v.name)).slice(0, 2);
  const it = n?.items.find((x) => x.path === seg.group);
  const what = it
    ? `${name} ${it.label}`
    : seg.group === "class"
      ? `${name} class`
      : name;
  return {
    title: `${what}: ${made.length ? "different, a patch" : "equal, no patch"}`,
    text:
      pair.length === 2
        ? `Before ${c(show(pair[0].value))}, now ${c(show(pair[1].value))}.${result || " Nothing to do."}`
        : `Compare both sides.${result}`,
    by,
  };
}

function propsText(seg: Segment, scene: Scene): string {
  const input = scene.inputs[seg.unit];
  return input ? `${c(show(input.prev))} and ${c(show(input.next))}` : "";
}

function countBelow(u: Unit, n: NodeInfo): number {
  return n.children.reduce(
    (sum, k) => sum + 1 + countBelow(u, u.nodes.get(k)!),
    0,
  );
}
