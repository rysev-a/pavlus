// The editor: the state of the plot, and what every action does with it. The
// rules — the graph, its values, the program — are the pure modules beside
// this; here they are wired to the plot (svg), the page (dom) and the small
// browser things (storage: the saved graph; document: the keyboard; dom: the
// wheel, the drags and the size of the board).

import { Component, type Effect, type Message, viewOf } from "@pavlus/client";
import {
  DomPlugin,
  documentEffector as doc,
  domEffector as dom,
  type KeyPayload,
  routerEffector as router,
  localStorageEffector as storage,
  storeEffector as store,
  svgEffector as svg,
  timeEffector as time,
} from "@pavlus/client/plugins";
import { evaluate, type Value, values } from "../../core/engine.ts";
import { LispError, parse as parseLisp } from "../../core/lisp.ts";
import {
  addNode,
  CATEGORIES,
  connect,
  type Drag,
  disconnect,
  type FnType,
  fnParamsOf,
  type GEdge,
  type GNode,
  itemText,
  type Kind,
  moveNode,
  NO_SEL,
  PV,
  parseExample,
  parseItem,
  removeNode,
  type Sel,
  SPECS,
  setParams,
  titleOf,
  typeOf,
  type Vp,
} from "../../core/model.ts";
import view from "../../pages/plot.pavlus";
import { exOfPath, exPathOf } from "../../pages/routes.ts";
import {
  boardTree,
  fitView,
  type MapLayout,
  mapLayout,
  START_H,
  START_W,
  toWorld,
  zoomAt,
} from "./canvas.ts";
import {
  renderStep,
  type ShapeCircle,
  type ShapeLine,
  type ShapeRect,
  type ShapeText,
} from "./demo.ts";
import { applySteps, type Exercise, fnTemplate } from "./ex-kit.ts";
import {
  casesOf,
  EX_SECTIONS,
  EXERCISES,
  readCase,
  sectionOf,
} from "./exercises.ts";
import { type WizMark, type WizTip, wizOf, wizPhasesOf } from "./wiz.ts";

const KEY = "vp-graph-v1";
const EX_KEY = "vp-ex-v1";
const SYNC = "vp-sync";

/** One row of the list of exercises: its number, its title, how it stands. */
export interface ExRow {
  id: string;
  num: string;
  title: string;
  done: boolean;
  active: boolean;
  mark: string;
  cls: string;
}

/** A parent section of the learn menu: folded open or closed, its rows inside. */
export interface ExGroup {
  name: string;
  /** the section's mark (a small picture kept with the section) */
  icon: string;
  open: boolean;
  /** "3 / 10" once some are answered, else just "10" */
  count: string;
  /** the whole class of the heading, composed here */
  cls: string;
  rows: ExRow[];
}

/** The card of the exercise on the plot: what it asks, a hint, and the demo. */
export interface TaskCard {
  show: boolean;
  title: string;
  brief: string;
  hint: string;
  /** the last Check, told on the card itself: "" unchecked, else its words */
  resCls: string;
  resText: string;
  /** the demo's frame now: the view box and the shapes it draws */
  demoBox: string;
  demoRects: ShapeRect[];
  demoLines: ShapeLine[];
  demoCircles: ShapeCircle[];
  demoTexts: ShapeText[];
  /** "2 / 7" — where the player stands */
  demoStep: string;
  /** the caption of the frame now */
  demoSay: string;
  /** the player runs by itself (❚❚ shows) / waits (▶ shows) */
  demoPlaying: boolean;
  demoPaused: boolean;
  /** the player stands on the first / the last frame */
  demoFirst: boolean;
  demoLast: boolean;
}

/** What the last Check of the exercise on the plot said. */
export interface ExRes {
  /** "" not checked yet, "right" the Out answers, "wrong" it does not (yet) */
  kind: "" | "right" | "wrong";
  /** what the Out showed when it was checked */
  got: string;
  /** what the reference answers on the case that failed ("" none failed) */
  want: string;
  /** the case that failed, counted from one (0: none) */
  at: number;
  /** the checks that passed, of how many ran */
  pass: number;
  total: number;
}

export const NO_RES: ExRes = {
  kind: "",
  got: "",
  want: "",
  at: 0,
  pass: 0,
  total: 0,
};

/** The build card when there is no walkthrough: nothing to show, nothing to step. */
const NO_BUILD: BuildUi = {
  on: false,
  k: 0,
  n: 0,
  why: "",
  first: true,
  hasIO: false,
  name: "",
  input: "",
  out: "",
};

/** How one section of the menu stands: open or closed. */
export type ExCat = { name: string; open: boolean };

/** The sections start open: the two marks beside Learn pull them all at once. */
const exCatsInit = (): ExCat[] =>
  EX_SECTIONS.map((s) => ({ name: s.name, open: true }));

/** The menu read top to bottom: a heading per section, its rows when open —
 *  a section stays folded even when its own exercise is on the plot. */
const exGroupsOf = (
  exId: string,
  exDone: string[],
  exCats: ExCat[],
): ExGroup[] =>
  EX_SECTIONS.map((s) => {
    const rows = EXERCISES.map((x, i) => {
      const done = exDone.includes(x.id);
      const active = x.id === exId;
      return {
        id: x.id,
        num: String(i + 1).padStart(2, "0"),
        title: x.title,
        done,
        active,
        mark: done ? "✓" : "",
        cls: done ? "is-done" : active ? "is-active" : "",
      };
    }).filter((r) => sectionOf(r.id) === s.name);
    const done = rows.filter((r) => r.done).length;
    const open = exCats.find((c) => c.name === s.name)?.open ?? true;
    return {
      name: s.name,
      icon: s.icon,
      open,
      count: done ? `${done} / ${rows.length}` : String(rows.length),
      cls: ["vp-learn__cat", open ? "" : "is-closed"].filter(Boolean).join(" "),
      rows: open ? rows : [],
    };
  });

const NO_BOX = "0 0 10 10";

const taskOf = (
  exId: string,
  res: ExRes,
  demoIx: number,
  demoPlay: boolean,
): TaskCard => {
  const ex = EXERCISES.find((x) => x.id === exId);
  const resText =
    res.kind === "right"
      ? `✓ ${res.pass} / ${res.total} checks pass — that is the answer. On to the next one!`
      : res.kind === "wrong"
        ? res.at > 0
          ? `Not yet — case ${res.at}: the Out shows ${res.got}, the reference shows ${res.want}. ${res.pass} / ${res.total} checks pass.`
          : `Not yet — the Out shows ${res.got}, the exercise wants ${ex?.expected ?? "…"}.`
        : "";
  const steps = ex?.demo.steps ?? [];
  const ix = steps.length ? Math.min(Math.max(demoIx, 0), steps.length - 1) : 0;
  const shapes = ex ? renderStep(steps[ix]!) : null;
  const playing = demoPlay && ix < steps.length - 1;
  return {
    show: !!ex,
    title: ex?.title ?? "",
    brief: ex?.brief ?? "",
    hint: ex?.hint ?? "",
    resCls:
      res.kind === "right"
        ? "is-right"
        : res.kind === "wrong"
          ? "is-wrong"
          : "",
    resText,
    demoBox: shapes?.box ?? NO_BOX,
    demoRects: shapes?.rects ?? [],
    demoLines: shapes?.lines ?? [],
    demoCircles: shapes?.circles ?? [],
    demoTexts: shapes?.texts ?? [],
    demoStep: steps.length ? `${ix + 1} / ${steps.length}` : "",
    demoSay: steps[ix]?.say ?? "",
    demoPlaying: playing,
    demoPaused: !playing,
    demoFirst: ix === 0,
    demoLast: ix >= steps.length - 1,
  };
};

/** What the inspector of the selected node or link reads. */
export interface Ins {
  /** the selection the fields belong to ("" when the panel is closed) */
  id: string;
  open: boolean;
  title: string;
  /** the word for what the selection is: number, array, operator, function… */
  typeLabel: string;
  isNum: boolean;
  isList: boolean;
  isExpr: boolean;
  isLink: boolean;
  /** the text in the fields: kept while the same thing stays selected */
  numDraft: string;
  exprDraft: string;
  /** what the expression in the field parses into, or what stops it */
  exprErr: string;
  /** the names the expression may use */
  exprNames: string;
  exprHint: string;
  /** the flags of the kinds with a field of their own */
  isStr: boolean;
  isObj: boolean;
  isJoin: boolean;
  isSplit: boolean;
  isSlice: boolean;
  /** what those fields hold while being typed */
  textDraft: string;
  sepDraft: string;
  delimDraft: string;
  fromDraft: string;
  toDraft: string;
  /** the cells of an array, as they are being typed */
  cells: { i: number; id: string; text: string }[];
  /** the rows of an object: a key, and the value it holds */
  rows: { i: number; id: string; k: string; v: string }[];
  /** the link the inspector shows: where it starts and where it lands */
  link: string;
  /** the value the selection answers, and what stopped it */
  out: string;
  err: string;
  /** the selection is a Function: it can be stepped into and composed */
  fnOpen: boolean;
  /** the selection is a Function: its inputs take kinds and examples */
  isFn: boolean;
  /** the inputs of the Function: a name, the kind chips, an example each */
  params: FnRowUi[];
}

/** One kind a Function's input may take, as a chip in the inspector. */
export interface FnTypeUi {
  /** the payload of the click: "<row>|<kind>" */
  id: string;
  lbl: string;
  /** the words of the chip's label: which input takes which kind */
  tip: string;
  /** the kind this input declares now */
  on: boolean;
}

/** One input of a Function, as the inspector shows it. */
export interface FnRowUi {
  i: number;
  /** the key of the row in the template */
  id: string;
  name: string;
  /** the example typed so far */
  ex: string;
  types: FnTypeUi[];
}

/** One board of the stack of functions: the fn whose body it is (its id, in
    the graph one level up) and the graph that was left behind there. */
export interface FnFrame {
  id: string;
  nodes: GNode[];
  edges: GEdge[];
}

/** One crumb of the trail of boards: the plot itself, or a Function the plot
    went into. The board the plot stands on now is the last crumb. */
export interface Crumb {
  /** the fn's id ("" for the plot itself) */
  id: string;
  name: string;
  /** how deep: 0 is the plot, 1 the first Function entered */
  level: number;
  /** the crumb's class: the board now, or one to click back to */
  cls: string;
}

/** The way back after the plot came up a level: the deeper path remembered
    stays — it still leads past the board just left, and the user may want
    down it again — until another child is entered somewhere above. */
const backOf = (prev: string[], left: string[]): string[] =>
  prev.length > left.length && left.every((id, i) => prev[i] === id)
    ? prev
    : left;

/** The guided build of a solution, as the task card shows it: which step the
    player stands on, why the next block goes in, and what the last block
    placed reads. */
export interface BuildUi {
  on: boolean;
  /** the step about to be applied, counted from one */
  k: number;
  /** how many steps the whole build has */
  n: number;
  /** why the next block goes in */
  why: string;
  /** nothing placed yet: back and home have nothing to undo */
  first: boolean;
  /** a block stands from the last step: its name and what it reads */
  hasIO: boolean;
  name: string;
  input: string;
  out: string;
}

export interface EdState {
  nodes: GNode[];
  edges: GEdge[];
  vp: Vp;
  sel: Sel;
  drag: Drag | null;
  /** the fields of the inspector, worked out from the selection */
  ins: Ins;
  /** what each node answers and what stops it, from the engine */
  vals: Record<string, string>;
  errs: Record<string, string>;
  /** the minimap: a dot per node, a hairline per link, the window of the view */
  map: MapLayout;
  /** the tab of the floating library whose tiles show */
  palTab: string;
  /** the left panel (the learn drawer) is shown */
  sideOpen: boolean;
  /** the width of the drawer, in px (its edge is carried by the pointer) */
  sideW: number;
  /** the tabs of the library, the active one marked */
  libTabs: LibTab[];
  /** the tiles of the active tab */
  libItems: LibItem[];
  /** the left panel is hidden (a class on the root) */
  sideClosed: boolean;
  /** the drawer's width, as a style */
  sideStyle: string;
  /** where the switcher of the panels sits, from its spot at the top middle */
  panOff: { x: number; y: number };
  /** the switcher's place, as a style */
  panStyle: string;
  /** the switcher's marks: every panel of the plot, shown or hidden */
  panBtns: PanBtnUi[];
  /** the exercise's card is asked for (the switcher may hide it) */
  taskOn: boolean;
  /** the solution's window is asked for */
  solOpen: boolean;
  /** the algorithm's window is asked for */
  algoOn: boolean;
  /** the floating library is asked for */
  libOpen: boolean;
  /** where the exercise's card sits, from its spot at the bottom middle */
  taskOff: { x: number; y: number };
  /** the card's place, as a style: it hangs from the bottom middle */
  taskStyle: string;
  /** where the algorithm's window sits, from its spot at the left, below */
  demoOff: { x: number; y: number };
  /** the algorithm's window place, as a style */
  demoStyle: string;
  /** where the solution's window sits, from its spot at the right, over the minimap */
  solOff: { x: number; y: number };
  /** the solution's window place, as a style */
  solStyle: string;
  /** where the floating library sits, from its spot at the top middle */
  libOff: { x: number; y: number };
  /** how wide the floating library is drawn */
  libW: number;
  /** the library stands tall: a narrow toolbar of icons instead of a wide
      panel of tabs and rows */
  libVert: boolean;
  /** the library's place and width, as a style */
  libStyle: string;
  /** the library lies flat (its size handle shows, its tabs carry names) */
  libHoriz: boolean;
  /** what the button that turns the library says */
  libTurnLbl: string;
  /** the mark the turning button wears: bars across to lay it flat, bars
      standing to stand it tall */
  libGlyph: string;
  /** which set of marks the library wears: sym, code, tag or duo */
  libVar: string;
  /** the four sets of marks, the chosen one marked */
  libVars: LibVarUi[];
  /** the whole class of the library panel, composed here */
  libCls: string;
  message: string;
  ready: boolean;
  /** the path of the address now ("/" the plain plot, else an exercise's) */
  route: string;
  /** the exercise on the plot now ("" when none) */
  exId: string;
  /** the exercises answered (kept between visits) */
  exDone: string[];
  /** the sections of the learn menu, folded and unfolded */
  exCats: ExCat[];
  /** the menu read top to bottom: a heading per section, its rows when open */
  exGroups: ExGroup[];
  /** the card of the exercise on the plot */
  task: TaskCard;
  /** what the last Check of that exercise said */
  exRes: ExRes;
  /** the frame of the exercise's demo the player stands on */
  demoIx: number;
  /** the demo plays by itself */
  demoPlay: boolean;
  /** the stack of Function boards the plot is inside of (empty: top board) */
  fnPath: FnFrame[];
  /** the trail of boards, the plot first: every crumb but the last is a way back */
  crumbs: Crumb[];
  /** the trail shows: the plot went into at least one Function, or one is
      remembered from just before */
  crumbTrail: boolean;
  /** the nested path left the last time the plot came up: one way back in */
  crumbBack: string[];
  /** the trail's place, as a style: it clears the left drawer */
  crumbStyle: string;
  /** the solution is being built piece by piece (the walkthrough is on) */
  buildOn: boolean;
  /** how many steps of the build have been applied */
  buildIx: number;
  /** what the task card shows of the build */
  build: BuildUi;
  /** an exercise is on the plot, its window asked for, and the walkthrough
      does not run: the algorithm's demo shows */
  demoOn: boolean;
  /** an exercise is on the plot and the solution's window is asked for */
  solShow: boolean;
  /** the exercise on the plot has a walkthrough: the solution's window can build */
  hasBuild: boolean;
  /** the wizard's beat: the shown step's phase it stands on (null: at rest) */
  wiz: { phase: number } | null;
  /** what the wizard shows now: whether it walks, the block or port it
      outlines on the plot, its words, and the library tile it points at */
  wizOn: boolean;
  wizMark: WizMark | null;
  wizTip: WizTip | null;
  wizHot: string;
}

/** A tab of the floating library: its name, whether its tiles show. */
export interface LibTab {
  name: string;
  active: boolean;
  /** the mark the tab wears: every tab is an icon, at any size */
  lbl: string;
  /** the tab's full name, shown on a hover */
  tip: string;
  /** the whole class of the tab's button, composed here */
  cls: string;
}

/** A tile of the library: what it adds, and how it looks. */
export interface LibItem {
  k: string;
  label: string;
  hint: string;
  /** the little picture of the node: its mark on the chip */
  glyph: string;
  /** the tile's name and use, shown on a hover */
  tip: string;
  /** the whole class of the tile's button, composed here */
  cls: string;
}

/** A mark of the switcher of the panels: which panel it asks for, and
    whether the panel shows now. */
export interface PanBtnUi {
  /** the panel the mark asks for: side, task, algo, sol or lib */
  id: string;
  /** the mark the button wears */
  glyph: string;
  /** what the button asks for, shown on a hover */
  tip: string;
  /** the panel shows now */
  on: boolean;
  /** the whole class of the button, composed here */
  cls: string;
}

/** The panels of the plot, in the order the switcher wears them. */
const PAN_PANELS: { id: string; glyph: string; tip: string }[] = [
  { id: "side", glyph: "☰", tip: "The learn panel" },
  { id: "task", glyph: "✎", tip: "The exercise's card" },
  { id: "algo", glyph: "◉", tip: "The algorithm's demo" },
  { id: "sol", glyph: "✓", tip: "The solution's steps" },
  { id: "lib", glyph: "λ", tip: "The library" },
];

const panBtnsOf = (
  sideOpen: boolean,
  taskOn: boolean,
  algoOn: boolean,
  solOpen: boolean,
  libOpen: boolean,
): PanBtnUi[] => {
  const ons: Record<string, boolean> = {
    side: sideOpen,
    task: taskOn,
    algo: algoOn,
    sol: solOpen,
    lib: libOpen,
  };
  return PAN_PANELS.map((p) => ({
    ...p,
    on: ons[p.id]!,
    cls: `vp-pan__btn${ons[p.id] ? " is-on" : " is-off"}`,
  }));
};

/** The marks the library tiles wear. Four sets, to compare and choose:
    sym — marks and symbols; code — the small words of the lisp; tag —
    upper-case tags; duo — the sym marks again, filled with the family's
    colour (the skin of the panel does that part). */
const GLYPH_SYM: Partial<Record<Kind, string>> = {
  num: "7",
  str: "A",
  list: "≡",
  obj: "{}",
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
  mod: "%",
  min: "≤",
  max: "≥",
  map: "∘",
  filter: "?",
  flat: "fm",
  fold: "fold",
  repeat: "↻",
  item: "nth",
  put: "put",
  take: "take",
  cat: "cat",
  len: "len",
  sum: "Σ",
  join: "⋯",
  if: "◇",
  switch: "⇄",
  gt: ">",
  lt: "<",
  eq: "=",
  and: "&",
  or: "|",
  not: "!",
  fn: "λ",
  call: "▶",
  arg: "in",
  split: "✂",
  slice: "[:]",
  out: "⇥",
};

const GLYPH_CODE: Partial<Record<Kind, string>> = {
  num: "num",
  str: "str",
  list: "list",
  obj: "obj",
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
  mod: "mod",
  min: "min",
  max: "max",
  map: "map",
  filter: "flt",
  flat: "flat",
  fold: "fold",
  repeat: "rep",
  item: "item",
  put: "put",
  take: "take",
  cat: "cat",
  len: "len",
  sum: "sum",
  join: "join",
  if: "if",
  switch: "sw",
  gt: ">",
  lt: "<",
  eq: "=",
  and: "and",
  or: "or",
  not: "not",
  fn: "fn",
  call: "call",
  arg: "in",
  split: "split",
  slice: "sl",
  out: "out",
};

const GLYPH_TAG: Partial<Record<Kind, string>> = {
  num: "NUM",
  str: "STR",
  list: "ARR",
  obj: "OBJ",
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
  mod: "MOD",
  min: "MIN",
  max: "MAX",
  map: "MAP",
  filter: "FLT",
  flat: "FLAT",
  fold: "FOLD",
  repeat: "REP",
  item: "ITEM",
  put: "PUT",
  take: "TAKE",
  cat: "CAT",
  len: "LEN",
  sum: "SUM",
  join: "JOIN",
  if: "IF",
  switch: "SW",
  gt: "GT",
  lt: "LT",
  eq: "EQ",
  and: "AND",
  or: "OR",
  not: "NOT",
  fn: "FN",
  call: "CALL",
  arg: "IN",
  split: "SPLIT",
  slice: "SL",
  out: "OUT",
};

const glyphOf = (k: Kind, libVar: string, label: string): string =>
  (libVar === "code"
    ? GLYPH_CODE[k]
    : libVar === "tag"
      ? GLYPH_TAG[k]
      : GLYPH_SYM[k]) ?? label;

/** The mark a family of the library wears: every tab is an icon, standing
    tall or lying flat, and the name lives on a hover. */
const CAT_ICON: Record<string, string> = {
  Input: "in",
  Math: "±",
  Iterators: "↻",
  Functions: "λ",
  Conditions: "?",
  Text: "T",
  Show: "⇥",
};

const libTabsOf = (palTab: string, hot = ""): LibTab[] =>
  CATEGORIES.map((c) => ({
    name: c.name,
    active: c.name === palTab,
    lbl: CAT_ICON[c.name] ?? c.name.slice(0, 1),
    tip: c.name,
    cls: [
      "vp-lib__tab",
      c.name === palTab ? "is-on" : "",
      c.items.some((i) => i.k === hot) ? "is-wiz" : "",
    ]
      .filter(Boolean)
      .join(" "),
  }));

const libItemsOf = (palTab: string, hot = "", libVar = "sym"): LibItem[] =>
  (CATEGORIES.find((c) => c.name === palTab)?.items ?? []).map((t) => ({
    k: t.k,
    label: t.label,
    hint: t.hint,
    glyph: glyphOf(t.k, libVar, t.label),
    tip: `${t.label} — ${t.hint}`,
    cls: [
      "vp-add",
      `vp-pal__chip--${SPECS[t.k].group}`,
      t.k === hot ? "is-wiz" : "",
    ]
      .filter(Boolean)
      .join(" "),
  }));

/** One set of marks the library can wear, as the switcher shows it. */
export interface LibVarUi {
  id: string;
  name: string;
  /** the one letter the switcher's button wears */
  lbl: string;
  tip: string;
  /** the whole class of the switcher's button, composed here */
  cls: string;
}

const LIB_VARS: { id: string; name: string; lbl: string; tip: string }[] = [
  { id: "sym", name: "Symbols", lbl: "A", tip: "A — marks and symbols" },
  { id: "code", name: "Words", lbl: "B", tip: "B — small words" },
  { id: "tag", name: "Tags", lbl: "C", tip: "C — upper-case tags" },
  { id: "duo", name: "Solid", lbl: "D", tip: "D — solid colour tiles" },
];

const libVarsOf = (on: string): LibVarUi[] =>
  LIB_VARS.map((v) => ({
    ...v,
    cls: ["vp-lib__var", v.id === on ? "is-on" : ""].filter(Boolean).join(" "),
  }));

// ---- the wizard lives in wiz.ts: what it shows for the step the build
// stands on, told to the plot as a mark (the block, the port, or the empty
// spot it lights) and the words pinned beside it ----

const noIns = (): Ins => ({
  id: "",
  open: false,
  title: "",
  typeLabel: "",
  isNum: false,
  isList: false,
  isExpr: false,
  isLink: false,
  numDraft: "",
  exprDraft: "",
  exprErr: "",
  exprNames: "",
  exprHint: "",
  isStr: false,
  isObj: false,
  isJoin: false,
  isSplit: false,
  isSlice: false,
  textDraft: "",
  sepDraft: "",
  delimDraft: "",
  fromDraft: "",
  toDraft: "",
  cells: [],
  rows: [],
  link: "",
  out: "",
  err: "",
  fnOpen: false,
  isFn: false,
  params: [],
});

/** The kinds a Function's input may take, as the chips wear them. */
const FN_KINDS: { id: FnType; lbl: string }[] = [
  { id: "any", lbl: "any" },
  { id: "num", lbl: "num" },
  { id: "str", lbl: "text" },
  { id: "list", lbl: "list" },
  { id: "obj", lbl: "obj" },
];

/** The rows of a Function's inputs: a name, the kind chips (the declared
    one lit), and the field of the example the input answers with. */
const insFnRows = (n: GNode): FnRowUi[] =>
  fnParamsOf(n).map((p, i) => ({
    i,
    id: `${n.id}:${i}`,
    name: p.name,
    ex: p.ex,
    types: FN_KINDS.map((t) => ({
      id: `${i}|${t.id}`,
      lbl: t.lbl,
      tip: `${p.name} takes ${t.lbl}`,
      on: p.type === t.id,
    })),
  }));

// ---- the demo: a pipeline, and two numbers into a function ----

const demoNodes: GNode[] = [
  { id: "n1", kind: "list", x: 40, y: 84, items: [6, 2, 8, 4] },
  { id: "n2", kind: "map", x: 216, y: 84, expr: "(* x 10)" },
  { id: "n3", kind: "filter", x: 380, y: 84, expr: "(> x 25)" },
  { id: "n4", kind: "sort", x: 544, y: 84 },
  { id: "n5", kind: "out", x: 708, y: 84 },
  { id: "n6", kind: "num", x: 40, y: 240, value: 7 },
  { id: "n7", kind: "num", x: 40, y: 320, value: 5 },
  { id: "n8", kind: "mul", x: 216, y: 240 },
  { id: "n9", kind: "out", x: 380, y: 240 },
];

const demoEdges: GEdge[] = [
  { id: "e1", from: "n1", to: "n2", slot: 0 },
  { id: "e2", from: "n2", to: "n3", slot: 0 },
  { id: "e3", from: "n3", to: "n4", slot: 0 },
  { id: "e4", from: "n4", to: "n5", slot: 0 },
  { id: "e5", from: "n6", to: "n8", slot: 0 },
  { id: "e6", from: "n7", to: "n8", slot: 1 },
  { id: "e7", from: "n8", to: "n9", slot: 0 },
];

export function initialState(): EdState {
  const nodes = demoNodes.map((n) => ({ ...n }));
  const edges = demoEdges.map((e) => ({ ...e }));
  const { vals, errs } = evaluate(nodes, edges);
  const vp = { x: 0, y: 0, z: 1 };
  return {
    nodes,
    edges,
    vp,
    sel: NO_SEL,
    drag: null,
    ins: noIns(),
    vals,
    errs,
    map: mapLayout(vp, nodes, edges),
    palTab: "Input",
    sideOpen: true,
    sideW: 176,
    libTabs: libTabsOf("Input"),
    libItems: libItemsOf("Input", "", "sym"),
    sideClosed: false,
    sideStyle: "width: 176px",
    panOff: { x: 0, y: 0 },
    panStyle: "transform: translate(calc(-50% + 0px), 0px)",
    panBtns: panBtnsOf(true, true, true, true, true),
    taskOn: true,
    solOpen: true,
    algoOn: true,
    libOpen: true,
    taskOff: { x: 0, y: 0 },
    taskStyle: "transform: translate(calc(-50% + 0px), 0px)",
    demoOff: { x: 0, y: 0 },
    demoStyle: "left:188px; bottom: 156px; transform: translate(0px, 0px)",
    solOff: { x: 0, y: 0 },
    solStyle: "transform: translate(0px, 0px)",
    libOff: { x: 0, y: 0 },
    libW: 680,
    libVert: true,
    libStyle:
      "left:188px; top:50%; transform: translate(0px, calc(-50% + 0px)); width: 56px",
    libHoriz: false,
    libTurnLbl: "Lay the library flat",
    libGlyph: "≡",
    libVar: "sym",
    libVars: libVarsOf("sym"),
    libCls: "vp-lib is-vert vp-lib--sym",
    message: "The plot is yours: drag, link, Shift or Cmd and the wheel zoom.",
    ready: false,
    route: "/",
    exId: "",
    exDone: [],
    exCats: exCatsInit(),
    exGroups: exGroupsOf("", [], exCatsInit()),
    task: taskOf("", NO_RES, 0, false),
    exRes: NO_RES,
    demoIx: 0,
    demoPlay: false,
    fnPath: [],
    crumbs: [{ id: "", name: "plot", level: 0, cls: "vp-crumb__cur" }],
    crumbTrail: false,
    crumbBack: [],
    crumbStyle: "left:188px",
    buildOn: false,
    buildIx: 0,
    build: NO_BUILD,
    demoOn: false,
    solShow: false,
    hasBuild: false,
    wiz: null,
    wizOn: false,
    wizMark: null,
    wizTip: null,
    wizHot: "",
  };
}

/** A saved graph, if it is one: the kinds must be known, the numbers too. */
function parseGraph(
  text: string | null,
): { nodes: GNode[]; edges: GEdge[] } | null {
  if (!text) return null;
  const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null;
  try {
    const raw = JSON.parse(text) as { nodes?: unknown[]; edges?: unknown[] };
    const nodes: GNode[] = [];
    for (const o of raw.nodes ?? []) {
      const n = o as Partial<GNode> & { json?: unknown };
      if (
        typeof n.id !== "string" ||
        typeof n.kind !== "string" ||
        !(n.kind in SPECS)
      )
        return null;
      const node: GNode = {
        id: n.id,
        kind: n.kind,
        x: Number(n.x) || 0,
        y: Number(n.y) || 0,
      };
      if (typeof n.value === "number") node.value = n.value;
      if (Array.isArray(n.items))
        node.items = n.items.filter(
          (x) =>
            typeof x === "number" ||
            typeof x === "string" ||
            (typeof x === "object" && x !== null && !Array.isArray(x)),
        );
      if (typeof n.expr === "string") node.expr = n.expr;
      if (typeof n.text === "string") node.text = n.text;
      if (Array.isArray(n.fields))
        node.fields = n.fields
          .filter(
            (f): f is { k: string; v: string } =>
              isObj(f) && typeof f.k === "string" && typeof f.v === "string",
          )
          .map((f) => ({ k: f.k, v: f.v }));
      else if (typeof n.json === "string" && n.json.trim()) {
        // an old save: its JSON object becomes the rows of keys and values
        try {
          const v: unknown = JSON.parse(n.json);
          if (isObj(v) && !Array.isArray(v))
            node.fields = Object.entries(v).map(([k, val]) => ({
              k,
              v: isObj(val) ? JSON.stringify(val) : String(val),
            }));
        } catch {
          // it was never a JSON object: the object starts empty
        }
      }
      if (typeof n.sep === "string") node.sep = n.sep;
      if (typeof n.delim === "string") node.delim = n.delim;
      if (typeof n.from === "string") node.from = n.from;
      if (typeof n.to === "string") node.to = n.to;
      if (typeof n.name === "string") node.name = n.name;
      if (isObj(n.pv) && typeof n.pv.on === "boolean")
        node.pv = {
          on: n.pv.on,
          w: Number(n.pv.w) || PV.defW,
          h: Number(n.pv.h) || PV.defH,
        };
      if (isObj(n.body)) {
        // a Function's own little board, saved inside it: the same reading,
        // one level down — a board with no nodes is a body not yet drawn
        const inner = parseGraph(JSON.stringify(n.body));
        if (inner && inner.nodes.length) node.body = inner;
      }
      nodes.push(node);
    }
    const ids = new Set(nodes.map((n) => n.id));
    const edges: GEdge[] = [];
    for (const o of raw.edges ?? []) {
      const e = o as Partial<GEdge>;
      if (
        typeof e.from !== "string" ||
        typeof e.to !== "string" ||
        (e.slot !== 0 && e.slot !== 1 && e.slot !== 2) ||
        !ids.has(e.from) ||
        !ids.has(e.to)
      )
        continue;
      edges.push({
        id: `${e.from}>${e.to}:${e.slot}`,
        from: e.from,
        to: e.to,
        slot: e.slot,
      });
    }
    return { nodes, edges };
  } catch {
    return null;
  }
}

/** Opens or shuts a Function's frame, wherever the block stands: on the
    plot's own board, or in a body a few Functions deep (`path` — the ids of
    the Functions above it, nearest first). Pure: the bodies along the way
    are copied, the old graph untouched. Null when there is nothing there. */
function unfold(
  nodes: GNode[],
  path: string[],
  id: string,
): { nodes: GNode[]; on: boolean } | null {
  if (path.length) {
    const at = nodes.findIndex((n) => n.id === path[0]);
    const host = nodes[at];
    if (!host?.body) return null;
    const inner = unfold(host.body.nodes, path.slice(1), id);
    if (!inner) return null;
    const copy = [...nodes];
    copy[at] = {
      ...host,
      body: { nodes: inner.nodes, edges: host.body.edges },
    };
    return { nodes: copy, on: inner.on };
  }
  const at = nodes.findIndex((n) => n.id === id);
  const fn = nodes[at];
  if (!fn || fn.kind !== "fn" || !fn.body) return null;
  const on = !(fn.pv?.on ?? false);
  const copy = [...nodes];
  copy[at] = {
    ...fn,
    pv: { on, w: fn.pv?.w ?? PV.defW, h: fn.pv?.h ?? PV.defH },
  };
  return { nodes: copy, on };
}

/** The words a link's inspector shows: where it starts and where it lands. */
const linkText = (nodes: GNode[], e: GEdge): string => {
  const a = nodes.find((n) => n.id === e.from);
  const b = nodes.find((n) => n.id === e.to);
  return `${a ? titleOf(a) : "?"} → ${b ? titleOf(b) : "?"}${b ? `, input ${e.slot + 1}` : ""}`;
};

export class Editor extends Component<EdState> {
  view = view;

  /** one store write answers "paint": one diff of the whole page */
  paint(msg: Message): Effect[] {
    const { prev, next } = msg.payload as { prev: EdState; next: EdState };
    return [DomPlugin.update(viewOf(this)!.diff(prev, next))];
  }

  // ---- plumbing ----

  /** Everything worked out from the graph and the selection, in one place. */
  _derive(s: EdState): Partial<EdState> {
    const { vals, errs } = this._deriveEval(s);
    const crumbs = this._crumbsOf(s);
    const node =
      s.sel.kind === "node"
        ? s.nodes.find((n) => n.id === s.sel.id)
        : undefined;
    const edge =
      s.sel.kind === "edge"
        ? s.edges.find((e) => e.id === s.sel.id)
        : undefined;
    const keep = s.ins.id === (node?.id ?? edge?.id ?? "");
    let ins: Ins;
    if (node) {
      const spec = SPECS[node.kind];
      const items = node.kind === "list" ? (node.items ?? []) : [];
      // the words typed so far in the cells stay while the items are the same
      const same = keep && s.ins.cells.length === items.length;
      ins = {
        ...noIns(),
        id: node.id,
        open: true,
        title: titleOf(node),
        typeLabel: typeOf(node.kind),
        isNum: node.kind === "num",
        isList: node.kind === "list",
        isExpr: !!spec.expr,
        exprNames: spec.expr?.names ?? "",
        exprHint: spec.expr?.hint ?? "",
        numDraft: String(node.value ?? 0),
        exprDraft: node.expr ?? "",
        isStr: node.kind === "str",
        isObj: node.kind === "obj",
        isJoin: node.kind === "join",
        isSplit: node.kind === "split",
        isSlice: node.kind === "slice",
        textDraft: node.text ?? "",
        sepDraft: node.sep ?? ",",
        delimDraft: node.delim ?? ",",
        fromDraft: node.from ?? "0",
        toDraft: node.to ?? "",
        cells: items.map((it, i) => ({
          i,
          id: `${node.id}:${i}`,
          text: same ? (s.ins.cells[i]?.text ?? itemText(it)) : itemText(it),
        })),
        rows: (node.kind === "obj" ? (node.fields ?? []) : []).map((f, i) => ({
          i,
          id: `${node.id}:${i}`,
          k: f.k,
          v: f.v,
        })),
        fnOpen: node.kind === "fn",
        isFn: node.kind === "fn",
        params: node.kind === "fn" ? insFnRows(node) : [],
      };
      // the words typed so far stay while this same node is the selection
      if (keep && s.ins.id === node.id) {
        ins.numDraft = s.ins.numDraft;
        ins.exprDraft = s.ins.exprDraft;
        ins.textDraft = s.ins.textDraft;
        ins.sepDraft = s.ins.sepDraft;
        ins.delimDraft = s.ins.delimDraft;
        ins.fromDraft = s.ins.fromDraft;
        ins.toDraft = s.ins.toDraft;
      }
      ins.out = vals[node.id] || "—";
      ins.err = errs[node.id] ?? "";
      if (ins.isExpr && ins.exprDraft.trim()) {
        try {
          parseLisp(ins.exprDraft);
          ins.exprErr = "";
        } catch (e) {
          ins.exprErr =
            e instanceof LispError ? e.message : "not a lisp expression";
        }
      }
    } else if (edge) {
      ins = {
        ...noIns(),
        id: edge.id,
        open: true,
        title: "Link",
        typeLabel: "relation",
        isLink: true,
        link: linkText(s.nodes, edge),
      };
    } else {
      ins = noIns();
    }
    const task = taskOf(s.exId, s.exRes, s.demoIx, s.demoPlay);
    const build = this._buildOf(s, vals, errs);
    const wiz = wizOf(s);
    // the demo hides while the walkthrough runs: the build walks instead
    const demoOn = !!s.exId && s.algoOn && !build.on;
    const solShow = !!s.exId && s.solOpen;
    return {
      vals,
      errs,
      ins,
      libTabs: libTabsOf(s.palTab, wiz.hot),
      libItems: libItemsOf(s.palTab, wiz.hot, s.libVar),
      sideClosed: !s.sideOpen,
      sideStyle: `width: ${s.sideW}px`,
      panStyle: `transform: translate(calc(-50% + ${s.panOff.x}px), ${s.panOff.y}px)`,
      panBtns: panBtnsOf(s.sideOpen, s.taskOn, s.algoOn, s.solOpen, s.libOpen),
      taskStyle: `transform: translate(calc(-50% + ${s.taskOff.x}px), ${s.taskOff.y}px)`,
      demoStyle: `left:${s.sideOpen ? s.sideW + 12 : 56}px; bottom: 156px; transform: translate(${s.demoOff.x}px, ${s.demoOff.y}px)`,
      solStyle: `transform: translate(${s.solOff.x}px, ${s.solOff.y}px)`,
      libStyle: s.libVert
        ? `left:${s.sideOpen ? s.sideW + 12 : 56}px; top:50%; transform: translate(${s.libOff.x}px, calc(-50% + ${s.libOff.y}px)); width: 56px`
        : `transform: translate(calc(-50% + ${s.libOff.x}px), ${s.libOff.y}px); width: ${s.libW}px`,
      libHoriz: !s.libVert,
      libTurnLbl: s.libVert ? "Lay the library flat" : "Stand the library tall",
      libGlyph: s.libVert ? "≡" : "⋮",
      libVars: libVarsOf(s.libVar),
      libCls: [
        "vp-lib",
        s.libVert ? "is-vert" : "",
        `vp-lib--${s.libVar}`,
        s.libOpen ? "" : "is-off",
      ]
        .filter(Boolean)
        .join(" "),
      map: mapLayout(
        s.vp,
        s.nodes,
        s.edges,
        s.drag?.kind === "map" ? s.drag : null,
      ),
      exGroups: exGroupsOf(s.exId, s.exDone, s.exCats),
      task: { ...task, show: task.show && s.taskOn },
      crumbs: crumbs,
      crumbTrail: crumbs.length > 1,
      crumbStyle: `left:${s.sideOpen ? s.sideW + 12 : 56}px`,
      build,
      demoOn,
      solShow,
      hasBuild: !!EXERCISES.find((x) => x.id === s.exId)?.build?.length,
      wizOn: wiz.on,
      wizMark: wiz.mark,
      wizTip: wiz.tip,
      wizHot: wiz.hot,
    };
  }

  /** The trail of boards: the plot first, then every Function gone into, in
      order — and past them, the way remembered from the last time the plot
      came up: every crumb still standing past the board now on is a way
      back inside, at every depth, until another child is entered. The crumb
      at the depth the plot stands at is the one it is on now. */
  _crumbsOf(s: EdState): Crumb[] {
    const crumbs: Crumb[] = [
      { id: "", name: "plot", level: 0, cls: "vp-crumb__go" },
    ];
    s.fnPath.forEach((lvl, i) => {
      const fn = lvl.nodes.find((m) => m.id === lvl.id);
      crumbs.push({
        id: lvl.id,
        name: fn ? titleOf(fn) : "λ",
        level: i + 1,
        cls: "vp-crumb__go",
      });
    });
    let board = s.nodes;
    for (let i = 0; i < s.crumbBack.length; i++) {
      if (i < s.fnPath.length) {
        if (s.crumbBack[i] !== s.fnPath[i]!.id) break; // another child came in
        continue;
      }
      const fn = board.find((m) => m.id === s.crumbBack[i]);
      if (!fn || fn.kind !== "fn") break; // the memory has gone stale
      crumbs.push({
        id: fn.id,
        name: titleOf(fn),
        level: i + 1,
        cls: "vp-crumb__go",
      });
      board = fn.body?.nodes ?? [];
    }
    crumbs[s.fnPath.length]!.cls = "vp-crumb__cur";
    return crumbs;
  }

  /** What the task card tells of a running build: the step to come, and the
      name and the reading of the block the last step put in place. */
  _buildOf(
    s: EdState,
    vals: Record<string, string>,
    errs: Record<string, string>,
  ): BuildUi {
    const ex = EXERCISES.find((x) => x.id === s.exId);
    const steps = ex?.build ?? [];
    if (!s.buildOn || !steps.length) return NO_BUILD;
    const ix = Math.min(Math.max(s.buildIx, 0), steps.length);
    const why = steps[Math.min(ix, steps.length - 1)]!.why;
    const last = steps[ix - 1];
    const tid = last?.add?.at(-1)?.id ?? last?.wires?.at(-1)?.to ?? "";
    const target = tid ? s.nodes.find((n) => n.id === tid) : undefined;
    if (!target)
      return {
        ...NO_BUILD,
        on: true,
        k: Math.min(ix + 1, steps.length),
        n: steps.length,
        why,
        first: ix === 0,
      };
    const feed = s.edges
      .filter((ed) => ed.to === tid)
      .sort((a, b) => a.slot - b.slot)[0];
    const src = feed ? s.nodes.find((n) => n.id === feed.from) : undefined;
    const read = (id: string): string => vals[id] || errs[id] || "—";
    return {
      on: true,
      k: Math.min(ix + 1, steps.length),
      n: steps.length,
      why,
      first: ix === 0,
      hasIO: true,
      name: titleOf(target),
      input: src ? read(src.id) : "—",
      out: read(tid),
    };
  }

  /** What every node of the board answers. Inside a Function, the boards are
      read top-down: each one feeds the In blocks of the Function below it —
      what the wires on the Function carry is what its inputs show. While a
      build walkthrough runs, the In blocks take their samples instead — the
      Functions of a composed solution are wired as steps, not before. */
  _deriveEval(s: EdState): ReturnType<typeof evaluate> {
    if (!s.fnPath.length) return evaluate(s.nodes, s.edges);
    const ex = EXERCISES.find((x) => x.id === s.exId);
    let seed: Map<string, Value> | undefined = undefined;
    let res = evaluate(s.nodes, s.edges, seed, true);
    for (let j = 1; j <= s.fnPath.length; j++) {
      const parent = s.fnPath[j - 1]!;
      // the board one level up, with every deeper board folded into its fns:
      // it answers for real, wires and all
      const up = this._foldFrom(s, j - 1);
      const got = values(up.nodes, up.edges, seed);
      const body =
        j === s.fnPath.length
          ? { nodes: s.nodes, edges: s.edges }
          : {
              nodes: s.fnPath[j]!.nodes,
              edges: s.fnPath[j]!.edges,
            };
      // the In blocks of the board below take what the Function's wires hold:
      // x is its first input, y its second — or, mid-build, the step's sample
      const next = new Map<string, Value>();
      const sample = s.buildOn
        ? ex?.examples?.find((sm) => sm.fn === parent.id)
        : undefined;
      for (const a of body.nodes)
        if (a.kind === "arg" && (a.name === "x" || a.name === "y")) {
          if (sample) {
            const v = sample.args[a.name === "x" ? 0 : 1];
            if (v !== undefined) next.set(a.id, v as Value);
          } else {
            const slot = a.name === "x" ? 0 : 1;
            const w = up.edges.find(
              (ed) => ed.to === parent.id && ed.slot === slot,
            );
            const v = w && got.get(w.from);
            if (v !== undefined) next.set(a.id, v);
            else {
              // while the Function is composed, its declared example answers
              const f = up.nodes.find((nd) => nd.id === parent.id);
              const p = f ? fnParamsOf(f)[slot] : undefined;
              const ev = p ? parseExample(p) : null;
              if (ev !== null) next.set(a.id, ev as Value);
            }
          }
        }
      seed = next.size ? next : undefined;
      res = evaluate(s.nodes, s.edges, seed, true);
    }
    return res;
  }

  /** The board `k` steps down the stack, with every board below it folded
      into the Functions it holds. `topGraph` is this at the top. */
  _foldFrom(s: EdState, k: number): { nodes: GNode[]; edges: GEdge[] } {
    const n = s.fnPath.length;
    const boardAt = (i: number): { nodes: GNode[]; edges: GEdge[] } =>
      i >= n
        ? { nodes: s.nodes, edges: s.edges }
        : { nodes: s.fnPath[i]!.nodes, edges: s.fnPath[i]!.edges };
    let cur = boardAt(n);
    for (let i = n - 1; i >= k; i--) {
      const fid = s.fnPath[i]!.id;
      const board = boardAt(i);
      cur = {
        nodes: board.nodes.map((m) => (m.id === fid ? { ...m, body: cur } : m)),
        edges: board.edges,
      };
    }
    return cur;
  }

  /** The whole program, the boards folded back into the Functions they belong
      to: what Check reads, and what the save keeps. */
  topGraph(s: EdState): { nodes: GNode[]; edges: GEdge[] } {
    return this._foldFrom(s, 0);
  }

  /** Changes some of the state; the panels, the plot and the saved graph follow. */
  _commit(
    state: EdState,
    patch: Partial<EdState>,
    extra: Effect[] = [],
    mount = false,
  ): Effect[] {
    const merged = {
      ...state,
      ...patch,
      // the graph moved on: the last Check's answer is no longer about it
      ...(patch.nodes || patch.edges ? { exRes: NO_RES } : {}),
    };
    const next: EdState = {
      ...merged,
      ...this._derive(merged),
    };
    return [
      store.merge("", next as unknown as Record<string, unknown>),
      ...(patch.nodes || patch.edges ? this._persist(next) : []),
      ...(patch.exDone ? this._persistEx(next) : []),
      ...this._paint(next, mount),
      ...extra,
    ];
  }

  /** A repaint only: the pointer moved while dragging. The minimap follows
      too — with its stretch held still while the map itself is dragged. */
  _light(state: EdState, patch: Partial<EdState>): Effect[] {
    const next: EdState = {
      ...state,
      ...patch,
      map: mapLayout(
        patch.vp ?? state.vp,
        state.nodes,
        state.edges,
        state.drag?.kind === "map" ? state.drag : null,
      ),
    };
    return [
      store.merge("", next as unknown as Record<string, unknown>),
      ...this._paint(next, false),
    ];
  }

  _paint(s: EdState, mount: boolean): Effect[] {
    if (!s.ready) return [];
    const tree = boardTree(s);
    return [
      mount
        ? svg.mount("#vp", tree, undefined, "miss")
        : svg.update("#vp", tree, "miss"),
    ];
  }

  // ---- lifecycle ----

  mounted(): Effect[] {
    return [
      storage.load(KEY, "loaded"),
      storage.load(EX_KEY, "exLoaded"),
      dom.watch("#vp", "boardSize"),
      dom.wheel("#vp", "boardWheel"),
      doc.keys("key", {
        root: ".vp",
        keys: ["Delete", "Backspace", "Escape", "z"],
      }),
      time.setTimeout(SYNC, 0, "sync"),
      // the address is heard last: a reload on an exercise's address puts it
      // back on the plot after the saved graph had its say
      router.listen("route.changed"),
    ];
  }

  sync(_msg: Message, state: EdState): Effect[] {
    return this._paint(state, true);
  }

  /** the svg update found nothing mounted yet (the page has just opened) */
  miss(_msg: Message, state: EdState): Effect[] {
    return this._paint(state, true);
  }

  /** The graph you had is back (or the demo stays, if there was none). */
  loaded(msg: Message, state: EdState): Effect[] {
    const text =
      (msg.payload as { text: string | null } | undefined)?.text ?? null;
    const graph = parseGraph(text);
    // nothing saved (or the route already put an exercise on the plot): the
    // plot stays as it is, only awake now
    if (!graph || state.exId)
      return this._commit(state, { ready: true }, [
        time.setTimeout(SYNC, 0, "sync"),
      ]);
    const message = graph.nodes.length
      ? "Your graph is back."
      : "The plot is yours: drag, link, Shift or Cmd and the wheel zoom.";
    return this._commit(
      { ...state, nodes: graph.nodes, edges: graph.edges, sel: NO_SEL },
      { ready: true, message },
      [time.setTimeout(SYNC, 0, "sync")],
    );
  }

  /** Which exercises were answered stays between visits. */
  exLoaded(msg: Message, state: EdState): Effect[] {
    const text =
      (msg.payload as { text: string | null } | undefined)?.text ?? null;
    if (!text) return [];
    try {
      const raw: unknown = JSON.parse(text);
      if (!Array.isArray(raw)) return [];
      const known = new Set(EXERCISES.map((x) => x.id));
      const exDone = raw.filter(
        (x): x is string => typeof x === "string" && known.has(x),
      );
      return this._commit(state, { exDone });
    } catch {
      return [];
    }
  }

  // ---- the exercises ----

  /** A copy of an exercise's node: nothing shared with the module's own data. */
  _cloneNode(n: GNode): GNode {
    return {
      ...n,
      ...(n.items
        ? {
            items: n.items.map((it) =>
              typeof it === "object" && it !== null ? { ...it } : it,
            ),
          }
        : {}),
      ...(n.fields ? { fields: n.fields.map((f) => ({ ...f })) } : {}),
      ...(n.body
        ? {
            body: {
              nodes: n.body.nodes.map((m) => this._cloneNode(m)),
              edges: n.body.edges.map((ed) => ({ ...ed })),
            },
          }
        : {}),
    };
  }

  /** The board a Function opens with: its drawn scheme, or the blank shape —
      an In for each input, an Out to answer. */
  _bodyOf(fn: GNode): { nodes: GNode[]; edges: GEdge[] } {
    return fn.body
      ? {
          nodes: fn.body.nodes.map((n) => this._cloneNode(n)),
          edges: fn.body.edges.map((e) => ({ ...e })),
        }
      : { nodes: fnTemplate().nodes.map((n) => this._cloneNode(n)), edges: [] };
  }

  // ---- the functions: a board per composed function ----

  /** A double-click on a Function steps into it: the plot becomes its own
      little board — the In blocks are its inputs, the Out its answer. */
  nodeEnter(msg: Message, state: EdState): Effect[] {
    const p = msg.payload as { id: string } | string;
    const id = typeof p === "string" ? p : p.id;
    const fn = state.nodes.find((n) => n.id === id);
    if (!fn || fn.kind !== "fn") return [];
    const body = this._bodyOf(fn);
    return this._commit(state, {
      fnPath: [...state.fnPath, { id, nodes: state.nodes, edges: state.edges }],
      crumbBack: [...state.fnPath.map((f) => f.id), id],
      nodes: body.nodes,
      edges: body.edges,
      sel: NO_SEL,
      drag: null,
      message: `Inside ${titleOf(fn)}: the In blocks are its inputs, the Out is its answer.`,
    });
  }

  /** The Compose button of the inspector: the same step in. */
  openFn(msg: Message, state: EdState): Effect[] {
    return this.nodeEnter(msg, state);
  }

  /** Back out: the board just drawn is written into the Function it belongs
      to, and the graph above takes the plot again. The path left behind is
      remembered once, so the crumbs can lead back in. */
  exitFn(_msg: Message, state: EdState): Effect[] {
    if (!state.fnPath.length) return [];
    const lvl = state.fnPath[state.fnPath.length - 1]!;
    const nodes = lvl.nodes.map((m) =>
      m.id === lvl.id
        ? { ...m, body: { nodes: state.nodes, edges: state.edges } }
        : m,
    );
    return this._commit(state, {
      nodes,
      edges: lvl.edges,
      fnPath: state.fnPath.slice(0, -1),
      crumbBack: backOf(
        state.crumbBack,
        state.fnPath.map((f) => f.id),
      ),
      sel: NO_SEL,
      drag: null,
      message: "The function keeps its scheme — call it where you need it.",
    });
  }

  /** A crumb clicked. On the way up: every board down to that level is
      written into the Function it belongs to, in one go, and the trail left
      behind is remembered. On the plot with a remembered trail: the first
      crumbs lead back inside, board by board. */
  crumbGo(msg: Message, state: EdState): Effect[] {
    const level = Number(msg.payload) || 0;
    if (level < state.fnPath.length) {
      let nodes = state.nodes;
      let edges = state.edges;
      let path = state.fnPath;
      while (path.length > level) {
        const lvl = path[path.length - 1]!;
        nodes = lvl.nodes.map((m) =>
          m.id === lvl.id ? { ...m, body: { nodes, edges } } : m,
        );
        edges = lvl.edges;
        path = path.slice(0, -1);
      }
      return this._commit(state, {
        nodes,
        edges,
        fnPath: path,
        crumbBack: backOf(
          state.crumbBack,
          state.fnPath.map((f) => f.id),
        ),
        sel: NO_SEL,
        drag: null,
        message: level
          ? "Back inside — the board is as you left it."
          : "The whole scheme, back on the plot.",
      });
    }
    // deeper than the board now on: the remembered way leads back in, one
    // crumb or every crumb of it — from the plot or from any level
    if (level > state.fnPath.length && state.crumbBack.length >= level) {
      const ids = state.crumbBack.slice(state.fnPath.length, level);
      if (ids.length !== level - state.fnPath.length) return []; // no such board in the memory
      let nodes = state.nodes;
      let edges = state.edges;
      const deep: FnFrame[] = [];
      let name = "λ";
      for (const id of ids) {
        const fn = nodes.find((m) => m.id === id);
        if (!fn || fn.kind !== "fn") return []; // the memory has gone stale
        deep.push({ id, nodes, edges });
        name = titleOf(fn);
        const body = this._bodyOf(fn);
        nodes = body.nodes;
        edges = body.edges;
      }
      return this._commit(state, {
        nodes,
        edges,
        fnPath: [...state.fnPath, ...deep],
        sel: NO_SEL,
        drag: null,
        message: `Back inside ${name}: the In blocks are its inputs, the Out is its answer.`,
      });
    }
    return [];
  }

  /** One section of the learn menu folds open or closed — even when one of
   *  its rows is the exercise on the plot. */
  toggleExCat(msg: Message, state: EdState): Effect[] {
    const name = msg.payload as string;
    return this._commit(state, {
      exCats: state.exCats.map((c) =>
        c.name === name ? { ...c, open: !c.open } : c,
      ),
    });
  }

  /** Every section folds away: only the headings stay. */
  collapseAll(_msg: Message, state: EdState): Effect[] {
    return this._commit(state, {
      exCats: state.exCats.map((c) => ({ ...c, open: false })),
    });
  }

  /** Every section unfolds: the whole list is back. */
  expandAll(_msg: Message, state: EdState): Effect[] {
    return this._commit(state, {
      exCats: state.exCats.map((c) => ({ ...c, open: true })),
    });
  }

  /** The fit for a scheme the plot is about to show: centered in what the
      floating panels leave — the aside takes its width from the left while
      it stands open — and never zoomed in past natural size, so a small
      scheme keeps its size and its air. */
  _fitOf(state: EdState, nodes: GNode[]): Vp {
    const left = state.sideOpen ? state.sideW + 16 : 0;
    return fitView({ ...state.vp }, nodes, {
      x: left,
      w: (state.vp.w ?? START_W) - left,
      maxZ: 1,
    });
  }

  /** An exercise takes the plot: its data and an Out, the rest is yours. */
  startEx(msg: Message, state: EdState): Effect[] {
    return this._startEx(state, msg.payload as string, true);
  }

  /** The one way an exercise is put on the plot. `go` also moves the address
      to the exercise's own — unless it is already there (the address itself
      asked for the exercise, or the row was clicked while the URL told of
      it): then no history entry is written, and the route coming back finds
      the plot already telling the same truth. */
  _startEx(state: EdState, id: string, go: boolean): Effect[] {
    const ex = EXERCISES.find((x) => x.id === id);
    if (!ex) return [];
    const path = exPathOf(id);
    const nav = go && state.route !== path;
    const nodes = ex.start.nodes.map((n) => this._cloneNode(n));
    const edges = ex.start.edges.map((e) => ({ ...e }));
    return this._commit(
      state,
      {
        exId: id,
        nodes,
        edges,
        sel: NO_SEL,
        drag: null,
        exRes: NO_RES,
        demoIx: 0,
        demoPlay: false,
        wiz: null,
        buildOn: false,
        buildIx: 0,
        crumbBack: [],
        fnPath: [],
        taskOff: { x: 0, y: 0 },
        demoOff: { x: 0, y: 0 },
        solOff: { x: 0, y: 0 },
        vp: this._fitOf(state, nodes),
        message: `${ex.title}: ${ex.brief}`,
        ...(nav ? { route: path } : {}),
      },
      nav ? [router.navigate(path)] : [],
    );
  }

  /** How the Out answers against the reference — on the exercise's own input
      and five or six more beside, so a graph has to work, not just show the
      one answer. The card itself carries the verdict, the message the case. */
  checkEx(_msg: Message, state: EdState): Effect[] {
    const ex = EXERCISES.find((x) => x.id === state.exId);
    if (!ex) return [];
    // the whole program, the boards folded into the functions they belong to:
    // the check reads the scheme as a whole, from wherever it was drawn
    const { nodes, edges } = this.topGraph(state);
    const outs = nodes.filter((n) => n.kind === "out");
    if (!outs.length)
      return this._commit(state, {
        exRes: { ...NO_RES, kind: "wrong", got: "no Out" },
        message: "Add an Out to show your answer.",
      });
    const { vals, errs } = evaluate(nodes, edges);
    const bad = outs.find((o) => errs[o.id]);
    if (bad)
      return this._commit(state, {
        exRes: { ...NO_RES, kind: "wrong", got: errs[bad.id]! },
        message: `The Out is not answering: ${errs[bad.id]}`,
      });
    let pass = 0;
    let total = 0;
    let at = 0;
    let got = "";
    let want = "";
    for (const c of casesOf(ex)) {
      const ref = readCase(ex.sol, c);
      if (ref.err || !ref.val) continue; // the reference cannot answer this one — the check skips it
      total++;
      const own = readCase({ nodes, edges }, c);
      if (!own.err && own.val === ref.val) pass++;
      else if (!at) {
        at = total;
        got = own.err || own.val || "nothing";
        want = ref.val;
      }
    }
    if (total && pass === total) {
      const hit = outs.find((o) => vals[o.id] === ex.expected);
      return this._commit(state, {
        exRes: {
          kind: "right",
          got: vals[hit?.id ?? outs[0]!.id] ?? "",
          want: "",
          at: 0,
          pass,
          total,
        },
        exDone: state.exDone.includes(ex.id)
          ? state.exDone
          : [...state.exDone, ex.id],
        message: `✓ ${ex.title} — correct! ${pass} of ${total} checks pass. On to the next one.`,
      });
    }
    if (!total) {
      // nothing to vary: the one check stands
      const shown = vals[outs[0]!.id] ?? "nothing";
      const ok = shown === ex.expected;
      return this._commit(state, {
        exRes: {
          kind: ok ? "right" : "wrong",
          got: shown,
          want: "",
          at: 0,
          pass: ok ? 1 : 0,
          total: 1,
        },
        exDone:
          ok && !state.exDone.includes(ex.id)
            ? [...state.exDone, ex.id]
            : state.exDone,
        message: ok
          ? `✓ ${ex.title} — correct! On to the next one.`
          : `Not yet — the Out shows ${shown}, the exercise wants ${ex.expected}.`,
      });
    }
    return this._commit(state, {
      exRes: { kind: "wrong", got, want, at, pass, total },
      message: `Not yet — case ${at}: the Out shows ${got}, the reference shows ${want} (${pass} / ${total} checks pass).`,
    });
  }

  /** Show how it goes: a solution with a walkthrough is built piece by piece
      — the simple blocks first, then the Functions out of them — and any
      other solution takes the plot whole. Either way the exercise is marked
      done. */
  solveEx(msg: Message, state: EdState): Effect[] {
    const id = (msg.payload as string) || state.exId;
    const ex = EXERCISES.find((x) => x.id === id);
    if (!ex) return [];
    // the walkthrough is the exercise on the plot: the address says so too
    const path = exPathOf(id);
    const nav = state.route !== path;
    const exDone = state.exDone.includes(ex.id)
      ? state.exDone
      : [...state.exDone, ex.id];
    if (ex.build?.length) {
      const { nodes, edges, fnPath } = this._buildReplay(ex, 0);
      return this._commit(
        state,
        {
          exId: id,
          nodes,
          edges,
          fnPath,
          sel: NO_SEL,
          drag: null,
          wiz: null,
          exDone,
          exRes: NO_RES,
          demoIx: 0,
          demoPlay: false,
          solOpen: true,
          buildOn: true,
          buildIx: 0,
          crumbBack: [],
          vp: this._fitOf(state, nodes),
          message: `Build ${ex.title} piece by piece — Next places the next block, and the card tells why.`,
          ...(nav ? { route: path } : {}),
        },
        nav ? [router.navigate(path)] : [],
      );
    }
    const nodes = ex.sol.nodes.map((n) => this._cloneNode(n));
    const edges = ex.sol.edges.map((e) => ({ ...e }));
    return this._commit(
      state,
      {
        exId: id,
        nodes,
        edges,
        sel: NO_SEL,
        drag: null,
        wiz: null,
        exDone,
        exRes: NO_RES,
        demoIx: 0,
        demoPlay: false,
        solOpen: true,
        buildOn: false,
        buildIx: 0,
        crumbBack: [],
        vp: this._fitOf(state, nodes),
        message: `This is how ${ex.title} goes — study the links, then try it yourself.`,
        ...(nav ? { route: path } : {}),
      },
      nav ? [router.navigate(path)] : [],
    );
  }

  /** A build replayed up to `upto` steps, on a fresh copy of the exercise's
      start: one implementation for the first step, ›, ◀ and ⏭ — they cannot
      drift apart. */
  _buildReplay(
    ex: Exercise,
    upto: number,
  ): { nodes: GNode[]; edges: GEdge[]; fnPath: FnFrame[] } {
    const start = {
      nodes: ex.start.nodes.map((n) => this._cloneNode(n)),
      edges: ex.start.edges.map((ed) => ({ ...ed })),
    };
    const { nodes, edges, fnPath } = applySteps(start, ex.build ?? [], upto);
    return { nodes, edges, fnPath };
  }

  /** The walkthrough stands on step `upto` (the steps applied so far); done
      when it reaches the end or is dismissed — the card hands back to the
      Algorithm tab, Check reads the whole scheme. The wizard never survives
      a landing. */
  _buildAt(state: EdState, upto: number): Effect[] {
    const ex = EXERCISES.find((x) => x.id === state.exId);
    const steps = ex?.build ?? [];
    if (!steps.length) return [];
    const at = Math.min(Math.max(upto, 0), steps.length);
    const done = at >= steps.length;
    const { nodes, edges, fnPath } = this._buildReplay(ex!, at);
    return this._commit(state, {
      nodes,
      edges,
      fnPath,
      sel: NO_SEL,
      drag: null,
      wiz: null,
      buildOn: !done,
      buildIx: at,
      crumbBack: [],
      // the walkthrough is over: the demo's window comes back
      ...(done && !state.algoOn ? { algoOn: true } : {}),
      message: done
        ? "The scheme is complete — press Check."
        : at
          ? `Block ${at} of ${steps.length} in place — Next places the next one.`
          : "The plot is cleared — Next places the first block.",
    });
  }

  buildNext(_msg: Message, state: EdState): Effect[] {
    return this._buildAt(state, state.buildIx + 1);
  }

  buildBack(_msg: Message, state: EdState): Effect[] {
    return this._buildAt(state, state.buildIx - 1);
  }

  buildHome(_msg: Message, state: EdState): Effect[] {
    return this._buildAt(state, 0);
  }

  buildEnd(_msg: Message, state: EdState): Effect[] {
    const ex = EXERCISES.find((x) => x.id === state.exId);
    return this._buildAt(state, ex?.build?.length ?? state.buildIx);
  }

  /** ✦ Show: the wizard walks this very step — where the block lives in the
      library, how it travels to the plot, and why it stands there. */
  /** The shown hand walks one step only while the Show button presses it
      on: every word it says stays on the plot until the next press. The
      first press lights the family, then the tile, then the spot or the
      port — and the last press lands the block, as Next would. */
  wizShow(msg: Message, state: EdState): Effect[] {
    if (state.wiz) return this.wizTick(msg, state);
    const ex = EXERCISES.find((x) => x.id === state.exId);
    const steps = ex?.build ?? [];
    if (!state.buildOn || !steps.length || state.buildIx >= steps.length)
      return [];
    const step = steps[state.buildIx]!;
    const kind = step.add?.[0]?.kind;
    const cat = kind
      ? CATEGORIES.find((c) => c.items.some((i) => i.k === kind))?.name
      : undefined;
    return this._commit(state, {
      wiz: { phase: 0 },
      ...(cat && cat !== state.palTab ? { palTab: cat } : {}),
    });
  }

  /** The wizard's next beat, on the player's press: no clock drives it, so
      a message is never taken away before it is read. The last beat lands
      the block, as Next would. */
  wizTick(_msg: Message, state: EdState): Effect[] {
    if (!state.wiz) return [];
    const ex = EXERCISES.find((x) => x.id === state.exId);
    const steps = ex?.build ?? [];
    const step =
      state.buildIx < steps.length ? steps[state.buildIx] : undefined;
    if (!step) return this._wizOff(state, {});
    if (state.wiz.phase + 1 < wizPhasesOf(step))
      return this._commit(state, { wiz: { phase: state.wiz.phase + 1 } });
    return this._buildAt(state, state.buildIx + 1);
  }

  /** The wizard is put away, with whatever else the caller wanted changed. */
  _wizOff(state: EdState, patch: Partial<EdState>): Effect[] {
    return this._commit(state, { wiz: null, ...patch });
  }

  /** The exercise is left; the plot is yours again. */
  stopEx(_msg: Message, state: EdState): Effect[] {
    return this._stopEx(state, true);
  }

  /** The one way an exercise is left. `go` also moves the address back to the
      plain plot — unless it is already there (the back button asked for it):
      then no history entry is written, and the route coming back finds the
      plot already plain. */
  _stopEx(state: EdState, go: boolean): Effect[] {
    const nav = go && state.route !== "/";
    return this._commit(
      state,
      {
        exId: "",
        exRes: NO_RES,
        demoIx: 0,
        demoPlay: false,
        wiz: null,
        buildOn: false,
        buildIx: 0,
        crumbBack: [],
        fnPath: [],
        taskOff: { x: 0, y: 0 },
        demoOff: { x: 0, y: 0 },
        solOff: { x: 0, y: 0 },
        ...(nav ? { route: "/" } : {}),
      },
      nav ? [router.navigate("/")] : [],
    );
  }

  /** The address said where it stands: an exercise's address puts that
      exercise back on the plot (a reload, a link from a friend, the back
      button), the plain one leaves it. Either way the route and the plot go
      on telling the same truth. */
  "route.changed"(msg: Message, state: EdState): Effect[] {
    const at = (msg.payload ?? {}) as { path?: string };
    const path = at.path ?? "/";
    if (state.route === path) return []; // the state tells this already
    const id = exOfPath(path);
    if (id) return this._startEx({ ...state, route: path }, id, false);
    if (state.exId) return this._stopEx({ ...state, route: path }, false);
    return this._commit(state, { route: path });
  }

  // ---- the demo player: a frame at a time, or playing on its own ----

  /** The player lands on a frame; a running player asks for the next one. */
  _demoAt(state: EdState, ix: number): Effect[] {
    const ex = EXERCISES.find((x) => x.id === state.exId);
    const last = Math.max((ex?.demo.steps.length ?? 1) - 1, 0);
    const at = Math.min(Math.max(ix, 0), last);
    const playing = state.demoPlay && at < last;
    return this._commit(
      state,
      { demoIx: at, demoPlay: playing },
      playing ? [time.setTimeout("vp-demo", 900, "demoTick")] : [],
    );
  }

  demoHome(_msg: Message, state: EdState): Effect[] {
    return this._demoAt(state, 0);
  }

  demoBack(_msg: Message, state: EdState): Effect[] {
    return this._demoAt(state, state.demoIx - 1);
  }

  demoNext(_msg: Message, state: EdState): Effect[] {
    return this._demoAt(state, state.demoIx + 1);
  }

  /** » jumps to the last frame; the run rests there. */
  demoEnd(_msg: Message, state: EdState): Effect[] {
    return this._demoAt(state, Number.MAX_SAFE_INTEGER);
  }

  /** ❚❚ stops the run (the waiting timer is called off); ▶ starts it —
      from the first frame when the player stood at the end. */
  demoToggle(_msg: Message, state: EdState): Effect[] {
    if (state.demoPlay)
      return this._commit(state, { demoPlay: false }, [time.cancel("vp-demo")]);
    const ex = EXERCISES.find((x) => x.id === state.exId);
    const last = Math.max((ex?.demo.steps.length ?? 1) - 1, 0);
    const restart = state.demoIx >= last;
    return this._commit(
      state,
      restart ? { demoPlay: true, demoIx: 0 } : { demoPlay: true },
      [time.setTimeout("vp-demo", 900, "demoTick")],
    );
  }

  /** The run's own beat: one frame on; the last frame puts the player at rest. */
  demoTick(_msg: Message, state: EdState): Effect[] {
    if (!state.demoPlay) return [];
    return this._demoAt(state, state.demoIx + 1);
  }

  /** The exercises answered are kept as their ids. */
  _persistEx(state: EdState): Effect[] {
    return [storage.save(EX_KEY, JSON.stringify(state.exDone))];
  }

  // ---- the box of the board, the wheel ----

  boardSize(msg: Message, state: EdState): Effect[] {
    const { w, h } = msg.payload as { w: number; h: number };
    if (state.vp.w === w && state.vp.h === h) return [];
    const first = state.vp.w === undefined;
    const vp = first
      ? this._fitOf({ ...state, vp: { ...state.vp, w, h } }, state.nodes)
      : { ...state.vp, w, h };
    return this._commit(state, { vp });
  }

  /** The wheel over the plot: a plain wheel pans — the world rides with the
      fingers, as far as it goes, walls or not — and Shift or Cmd (or a pinch)
      zooms toward the pointer. */
  boardWheel(msg: Message, state: EdState): Effect[] {
    const p = msg.payload as {
      dx?: number;
      dy: number;
      x: number;
      y: number;
      mx?: number;
      my?: number;
      zoom?: boolean;
    };
    if (p.zoom === false) {
      // the scroll the plot never had: the view rides it, like a page's scrollTop
      const vp = {
        ...state.vp,
        x: state.vp.x + (p.dx ?? 0) / state.vp.z,
        y: state.vp.y + p.dy / state.vp.z,
      };
      if (vp.x === state.vp.x && vp.y === state.vp.y) return [];
      return this._light(state, { vp });
    }
    // Shift turns a vertical wheel into a horizontal one in some browsers
    const wheel = p.dy !== 0 ? p.dy : (p.dx ?? 0);
    const factor = Math.exp(-wheel * 0.0018);
    const zoomed = zoomAt(state.vp, factor, p.x, p.y);
    const vp = {
      ...zoomed,
      x: zoomed.x - (p.mx ?? 0) / zoomed.z,
      y: zoomed.y - (p.my ?? 0) / zoomed.z,
    };
    return this._light(state, { vp });
  }

  // ---- the keyboard ----

  key(msg: Message, state: EdState): Effect[] {
    const k = msg.payload as KeyPayload;
    if (k.key === "Escape") return this._escape(state);
    if (k.key === "Delete" || k.key === "Backspace")
      return this._removeSel(state);
    if (k.key === "z" && k.ctrl) return [store.undo()];
    return [];
  }

  _escape(state: EdState): Effect[] {
    if (state.drag) return this._commit(state, { drag: null });
    if (state.sel.kind !== "") return this._commit(state, { sel: NO_SEL });
    return [];
  }

  // ---- the palette ----

  /** A new node, near the middle of the view (a little to the side each time). */
  add(msg: Message, state: EdState): Effect[] {
    const kind = msg.payload as Kind;
    if (!(kind in SPECS)) return [];
    const w = state.vp.w ?? 1180;
    const h = state.vp.h ?? 740;
    const n = state.nodes.length;
    const cx = state.vp.x + w / state.vp.z / 2 - 60 + (n % 5) * 36;
    const cy = state.vp.y + h / state.vp.z / 2 - 40 + ((n * 29) % 7) * 24;
    const { nodes, id } = addNode(state.nodes, kind, cx, cy);
    return this._commit(state, {
      nodes,
      sel: { kind: "node", id } as Sel,
      drag: null,
      message: `${SPECS[kind].title} added.`,
    });
  }

  /** A press on a library item: the node hangs off the pointer to be dropped
      on the plot. A plain click (released off the plot) adds it the old way,
      by the middle of the view — the click arrives after the drop. */
  palDown(msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    const k = msg.payload as Kind;
    if (!(k in SPECS)) return [];
    return [
      ...this._commit(state, {
        drag: { kind: "new", k, x: null, y: null },
      }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  // ---- the plot ----

  /** A press on the cloth of the plot: the view is taken where it is. */
  cvDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, {
        sel: NO_SEL,
        drag: {
          kind: "pan",
          cx: null,
          cy: null,
        },
      }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** A press on the minimap: the view jumps there (the first move the drag
      sends does it), then follows the pointer. The drag reads the pointer
      against the map itself, so its place is the map's own pixels. */
  mapDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    const box = mapLayout(state.vp, state.nodes, state.edges);
    return [
      ...this._commit(state, {
        drag: {
          kind: "map",
          s: box.s,
          region: box.region,
          ox: box.ox,
          oy: box.oy,
        },
      }),
      dom.drag("dragMove", "#vp-map"),
    ];
  }

  /** A press on a node: it is selected, and the window follows the pointer.
      The middle button belongs to the plot, though: it pans from anywhere. */
  nodeDown(msg: Message, state: EdState): Effect[] {
    const { id, x, y } = msg.payload as { id: string; x?: number; y?: number };
    const n = state.nodes.find((n) => n.id === id);
    if (!n || state.drag) return [];
    if (msg.event?.button === 1) return this.cvDown(msg, state);
    // the press arrives in the board's pixels: take it into the world
    const at =
      typeof x === "number" && typeof y === "number"
        ? toWorld(state.vp, x, y)
        : null;
    return [
      ...this._commit(state, {
        sel: { kind: "node", id } as Sel,
        drag: {
          kind: "node",
          id,
          x: n.x,
          y: n.y,
          // wherever on the node the grab was, that very spot stays under the
          // pointer: the corner that moved is the corner that was held
          ox: at ? at.x - n.x : 0,
          oy: at ? at.y - n.y : 0,
          moved: false,
        },
      }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** A press on an input: it selects (the links start at the outputs). */
  inDown(msg: Message, state: EdState): Effect[] {
    const { id } = msg.payload as { id: string };
    if (!state.nodes.some((n) => n.id === id)) return [];
    return this._commit(state, { sel: { kind: "node", id } as Sel });
  }

  /** A press on an output: a link starts, and the window follows the pointer. */
  outDown(msg: Message, state: EdState): Effect[] {
    const { id, x, y } = msg.payload as { id: string; x: number; y: number };
    if (!state.nodes.some((n) => n.id === id) || state.drag) return [];
    // the link starts where the pointer is, in the world's coordinates
    const at = toWorld(state.vp, x, y);
    return [
      ...this._commit(state, {
        sel: { kind: "node", id } as Sel,
        drag: { kind: "link", from: id, x: at.x, y: at.y, over: null },
      }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The pointer, followed by the window — not just the plot: a drag goes on
      over the panels and past the edges of the page. A link lands where the
      `data-drop` under the pointer says (a node, or a node and its slot), so
      it may be dropped anywhere over a node. */
  dragMove(msg: Message, state: EdState): Effect[] {
    const d = state.drag;
    if (!d) return [];
    const p = msg.payload as {
      x: number;
      y: number;
      done: boolean;
      cancel?: boolean;
      rx?: number;
      ry?: number;
      inside?: boolean;
      over?: string | null;
    };
    if (p.done || p.cancel)
      return this._drop(state, d, !!p.cancel, p.inside === true);
    if (d.kind === "pan") {
      if (d.cx === null || d.cy === null)
        return this._light(state, { drag: { ...d, cx: p.x, cy: p.y } });
      const dx = p.x - d.cx;
      const dy = p.y - d.cy;
      if (!dx && !dy) return [];
      // the view slides by the step the pointer just made, from where the view
      // is now — every move adds its own step, however many moves come
      const x = state.vp.x - dx / state.vp.z;
      const y = state.vp.y - dy / state.vp.z;
      return this._light(state, {
        drag: { ...d, cx: p.x, cy: p.y },
        vp: { ...state.vp, x, y },
      });
    }
    // the card of the exercise and the drawer's edge read the pointer against
    // the window, not against the board — so they go before the board's box
    if (d.kind === "task") {
      if (d.x === null || d.y === null)
        return this._commit(state, { drag: { ...d, x: p.x, y: p.y } });
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!dx && !dy) return [];
      // every step of the pointer adds its own step to where the card sits
      return this._commit(state, {
        drag: { ...d, x: p.x, y: p.y },
        taskOff: { x: state.taskOff.x + dx, y: state.taskOff.y + dy },
      });
    }
    // the algorithm's and the solution's windows ride the same way, each by
    // its own offset
    if (d.kind === "demo") {
      if (d.x === null || d.y === null)
        return this._commit(state, { drag: { ...d, x: p.x, y: p.y } });
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!dx && !dy) return [];
      return this._commit(state, {
        drag: { ...d, x: p.x, y: p.y },
        demoOff: { x: state.demoOff.x + dx, y: state.demoOff.y + dy },
      });
    }
    if (d.kind === "sol") {
      if (d.x === null || d.y === null)
        return this._commit(state, { drag: { ...d, x: p.x, y: p.y } });
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!dx && !dy) return [];
      return this._commit(state, {
        drag: { ...d, x: p.x, y: p.y },
        solOff: { x: state.solOff.x + dx, y: state.solOff.y + dy },
      });
    }
    // the switcher of the panels rides the same way, by its own offset
    if (d.kind === "menu") {
      if (d.x === null || d.y === null)
        return this._commit(state, { drag: { ...d, x: p.x, y: p.y } });
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!dx && !dy) return [];
      return this._commit(state, {
        drag: { ...d, x: p.x, y: p.y },
        panOff: { x: state.panOff.x + dx, y: state.panOff.y + dy },
      });
    }
    // the floating library moves and widens the same way, by its own handles
    if (d.kind === "lib") {
      if (d.x === null || d.y === null)
        return this._commit(state, { drag: { ...d, x: p.x, y: p.y } });
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!dx && !dy) return [];
      return this._commit(state, {
        drag: { ...d, x: p.x, y: p.y },
        libOff: { x: state.libOff.x + dx, y: state.libOff.y + dy },
      });
    }
    if (d.kind === "libW") {
      if (d.cx === null)
        return this._commit(state, { drag: { ...d, cx: p.x } });
      const dx = p.x - d.cx;
      if (!dx) return [];
      const w = Math.round(Math.min(Math.max(state.libW + dx, 420), 1200));
      return this._commit(state, {
        drag: { ...d, cx: p.x },
        ...(w === state.libW ? {} : { libW: w }),
      });
    }
    if (d.kind === "side") {
      const w = Math.round(Math.min(Math.max(p.x, 150), 420));
      if (w === state.sideW) return [];
      return this._commit(state, { sideW: w });
    }
    // the pointer rides in as the world's coordinates: the board's box in px,
    // divided by the zoom, from the view's corner
    if (p.rx === undefined || p.ry === undefined) return [];
    if (d.kind === "map") {
      const W = state.vp.w ?? START_W;
      const H = state.vp.h ?? START_H;
      // the pointer, through the map's stretch and its letterbox, into the world
      const wx = d.region.x + (p.rx - d.ox) / d.s;
      const wy = d.region.y + (p.ry - d.oy) / d.s;
      const vp = {
        ...state.vp,
        x: wx - W / state.vp.z / 2,
        y: wy - H / state.vp.z / 2,
      };
      if (vp.x === state.vp.x && vp.y === state.vp.y) return [];
      return this._light(state, { vp });
    }
    // the pointer, in the world's coordinates
    const wx = state.vp.x + p.rx / state.vp.z;
    const wy = state.vp.y + p.ry / state.vp.z;
    if (d.kind === "node") {
      // the grab is kept: the held spot rides under the pointer, not the corner
      const x = Math.round(wx - d.ox);
      const y = Math.round(wy - d.oy);
      const moved = d.moved || Math.abs(x - d.x) + Math.abs(y - d.y) > 3;
      if (x === d.x && y === d.y) return [];
      return this._light(state, { drag: { ...d, x, y, moved } });
    }
    if (d.kind === "new") {
      const x = Math.round(wx);
      const y = Math.round(wy);
      if (x === d.x && y === d.y) return [];
      return this._light(state, { drag: { ...d, x, y } });
    }
    const x = Math.round(wx);
    const y = Math.round(wy);
    const over = p.over ?? null;
    if (x === d.x && y === d.y && over === d.over) return [];
    return this._light(state, { drag: { ...d, x, y, over } });
  }

  /** The pointer let go: a move is kept, a link lands, a library node drops
      where the plot was under it — or the gesture was taken from us (a pinch,
      a scroll) and everything stays as it was. */
  _drop(state: EdState, d: Drag, cancelled: boolean, inside = false): Effect[] {
    if (
      cancelled ||
      d.kind === "pan" ||
      d.kind === "map" ||
      d.kind === "task" ||
      d.kind === "demo" ||
      d.kind === "sol" ||
      d.kind === "side" ||
      d.kind === "lib" ||
      d.kind === "libW" ||
      d.kind === "menu"
    )
      return this._commit(state, { drag: null });
    if (d.kind === "new") {
      // released off the plot: it was a click, and the click adds the node
      if (!inside || d.x === null || d.y === null)
        return this._commit(state, { drag: null });
      const spec = SPECS[d.k];
      const { nodes, id } = addNode(
        state.nodes,
        d.k,
        d.x - spec.w / 2,
        d.y - spec.h / 2,
      );
      return this._commit(state, {
        nodes,
        sel: { kind: "node", id } as Sel,
        drag: null,
        message: `${spec.title} dropped.`,
      });
    }
    if (d.kind === "node")
      return d.moved
        ? this._commit(state, {
            nodes: moveNode(state.nodes, d.id, d.x, d.y),
            drag: null,
          })
        : this._commit(state, { drag: null });
    const over = d.over;
    if (over) {
      const at = over.indexOf(":");
      const to = at > 0 ? over.slice(0, at) : over;
      if (to !== d.from) {
        const slot = at > 0 ? (Number(over.slice(at + 1)) as 0 | 1) : null;
        return slot === null
          ? this._linkFree(state, d.from, to)
          : this._link(state, d.from, to, slot);
      }
    }
    return this._commit(state, { drag: null });
  }

  /** A link into the first free input of `to` — refused with words when it cannot be. */
  _linkFree(state: EdState, from: string, toId: string): Effect[] {
    const target = state.nodes.find((n) => n.id === toId);
    if (!target) return this._commit(state, { drag: null });
    const slots = [0, 1] as const;
    const free = slots.find(
      (s) =>
        s < SPECS[target.kind].ins.length &&
        !state.edges.some((e) => e.to === target.id && e.slot === s),
    );
    if (free === undefined)
      return this._commit(state, {
        drag: null,
        message: `${SPECS[target.kind].title} takes no input.`,
      });
    return this._link(state, from, toId, free as 0 | 1);
  }

  /** A link from `from` to input `slot` of `to` — refused with words when it cannot be. */
  _link(state: EdState, from: string, to: string, slot: 0 | 1): Effect[] {
    const r = connect(state.nodes, state.edges, from, to, slot);
    if ("error" in r)
      return this._commit(state, { drag: null, message: r.error });
    return this._commit(state, {
      edges: r.edges,
      drag: null,
      sel: { kind: "node", id: to } as Sel,
      message: "Linked.",
    });
  }

  /** A press on a link: the link goes away. */
  edgeClick(msg: Message, state: EdState): Effect[] {
    const { id } = msg.payload as { id: string };
    if (!state.edges.some((e) => e.id === id)) return [];
    return this._commit(state, {
      edges: disconnect(state.edges, id),
      sel: NO_SEL,
      drag: null,
      message: "Link removed.",
    });
  }

  /** The little × of a selected node. */
  nodeDel(msg: Message, state: EdState): Effect[] {
    return this._removeSel(state, (msg.payload as { id: string }).id);
  }

  /** The Remove button of the inspector. */
  removeSel(_msg: Message, state: EdState): Effect[] {
    return this._removeSel(state);
  }

  // ---- removing ----

  _removeSel(
    state: EdState,
    id = state.sel.kind === "node" ? state.sel.id : "",
  ): Effect[] {
    if (state.sel.kind === "node" || id) {
      const gone = state.nodes.find((n) => n.id === (id || state.sel.id));
      if (!gone) return [];
      const { nodes, edges } = removeNode(state.nodes, state.edges, gone.id);
      return this._commit(state, {
        nodes,
        edges,
        sel: NO_SEL,
        drag: null,
        message: `${titleOf(gone)} removed.`,
      });
    }
    if (state.sel.kind === "edge") {
      return this._commit(state, {
        edges: disconnect(state.edges, state.sel.id),
        sel: NO_SEL,
        drag: null,
        message: "Link removed.",
      });
    }
    return [];
  }

  // ---- the inspector ----

  setNum(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "num") return [];
    const value = Number(text);
    const patch: Partial<EdState> = { ins: { ...state.ins, numDraft: text } };
    if (text.trim() && Number.isFinite(value))
      patch.nodes = setParams(state.nodes, n.id, { value });
    return this._commit(state, patch);
  }

  /** One cell of an array, as it is being typed: a number stays a number. */
  setItem(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "list") return [];
    const items = [...(n.items ?? [])];
    if (i < 0 || i >= items.length) return [];
    items[i] = text.trim() ? parseItem(text) : 0;
    // the words stay as they were typed (the derive keeps them)
    const cells = state.ins.cells.map((c) => (c.i === i ? { ...c, text } : c));
    return this._commit(state, {
      ins: { ...state.ins, cells },
      nodes: setParams(state.nodes, n.id, { items }),
    });
  }

  /** A cell's little ×: the item is gone. */
  removeItem(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "list") return [];
    const items = (n.items ?? []).filter((_, j) => j !== i);
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { items }),
    });
  }

  /** Another cell, at the end of the array. */
  addItem(msg: Message, state: EdState): Effect[] {
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "list") return [];
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { items: [...(n.items ?? []), 0] }),
    });
  }

  /** A key of an object, as it is being typed. */
  setKey(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "obj") return [];
    const fields = [...(n.fields ?? [])];
    if (i < 0 || i >= fields.length) return [];
    fields[i] = { ...fields[i]!, k: text };
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { fields }),
    });
  }

  /** A value of an object, as it is being typed. */
  setVal(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "obj") return [];
    const fields = [...(n.fields ?? [])];
    if (i < 0 || i >= fields.length) return [];
    fields[i] = { ...fields[i]!, v: text };
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { fields }),
    });
  }

  /** Another row, at the end of the object. */
  addField(msg: Message, state: EdState): Effect[] {
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "obj") return [];
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, {
        fields: [...(n.fields ?? []), { k: "", v: "" }],
      }),
    });
  }

  /** A row's little ×: the field is gone. */
  removeField(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "obj") return [];
    const fields = (n.fields ?? []).filter((_, j) => j !== i);
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { fields }),
    });
  }

  /** A Function input's kind of value, as clicked in the inspector. */
  setFnType(msg: Message, state: EdState): Effect[] {
    const pay = String(msg.payload);
    const bar = pay.indexOf("|");
    if (bar < 0 || state.sel.kind !== "node") return [];
    const i = Number(pay.slice(0, bar));
    const type = pay.slice(bar + 1);
    const n = state.nodes.find((x) => x.id === state.sel.id);
    if (n?.kind !== "fn" || !FN_KINDS.some((t) => t.id === type)) return [];
    const params = [...fnParamsOf(n)];
    if (!Number.isInteger(i) || i < 0 || i >= params.length) return [];
    params[i] = { ...params[i]!, type: type as FnType };
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { params }),
    });
  }

  /** A Function input's example, as it is being typed. */
  setFnEx(msg: Message, state: EdState): Effect[] {
    const i = msg.payload as number;
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "fn") return [];
    const params = [...fnParamsOf(n)];
    if (i < 0 || i >= params.length) return [];
    params[i] = { ...params[i]!, ex: text };
    return this._commit(state, {
      nodes: setParams(state.nodes, n.id, { params }),
    });
  }

  setExpr(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (!n || !SPECS[n.kind].expr) return [];
    return this._commit(state, {
      ins: { ...state.ins, exprDraft: text },
      nodes: setParams(state.nodes, n.id, { expr: text }),
    });
  }

  /** The words of a `str`: any text goes. */
  setText(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "str") return [];
    return this._commit(state, {
      ins: { ...state.ins, textDraft: text },
      nodes: setParams(state.nodes, n.id, { text }),
    });
  }

  /** `join`'s separator: any text goes. */
  setSep(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "join") return [];
    return this._commit(state, {
      ins: { ...state.ins, sepDraft: text },
      nodes: setParams(state.nodes, n.id, { sep: text }),
    });
  }

  /** `split`'s delimiter: any text goes. */
  setDelim(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "split") return [];
    return this._commit(state, {
      ins: { ...state.ins, delimDraft: text },
      nodes: setParams(state.nodes, n.id, { delim: text }),
    });
  }

  /** The window of a `slice`: a number sets it, empty clears it. */
  setFrom(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "slice") return [];
    const patch: Partial<EdState> = { ins: { ...state.ins, fromDraft: text } };
    if (!text.trim() || Number.isFinite(Number(text)))
      patch.nodes = setParams(state.nodes, n.id, {
        from: text.trim() ? String(Number(text)) : "",
      });
    return this._commit(state, patch);
  }

  setTo(msg: Message, state: EdState): Effect[] {
    const text = msg.event?.value ?? "";
    if (state.sel.kind !== "node") return [];
    const n = state.nodes.find((n) => n.id === state.sel.id);
    if (n?.kind !== "slice") return [];
    const patch: Partial<EdState> = { ins: { ...state.ins, toDraft: text } };
    if (!text.trim() || Number.isFinite(Number(text)))
      patch.nodes = setParams(state.nodes, n.id, {
        to: text.trim() ? String(Number(text)) : "",
      });
    return this._commit(state, patch);
  }

  closeIns(_msg: Message, state: EdState): Effect[] {
    return this._commit(state, { sel: NO_SEL });
  }

  // ---- the chrome ----

  /** A tab of the floating library is chosen: its tiles show. */
  palTab(msg: Message, state: EdState): Effect[] {
    const name = msg.payload as string;
    if (!CATEGORIES.some((c) => c.name === name)) return [];
    return this._commit(state, { palTab: name });
  }

  /** The library turns: lying flat it is a wide panel with tabs and rows;
      standing tall it is a narrow toolbar of icons, one family's tiles open
      beside it. */
  libTurn(_msg: Message, state: EdState): Effect[] {
    return this._commit(state, { libVert: !state.libVert });
  }

  /** The library wears another set of marks: one of the four the switcher
      offers. */
  libVar(msg: Message, state: EdState): Effect[] {
    const id = msg.payload as string;
    if (!LIB_VARS.some((v) => v.id === id)) return [];
    return this._commit(state, { libVar: id });
  }

  /** The left panel (the learn drawer) is shown or hidden. */
  toggleSide(_msg: Message, state: EdState): Effect[] {
    return this._commit(state, { sideOpen: !state.sideOpen });
  }

  /** A mark of the switcher is pressed: the learn panel shows or hides — a
      real show, a real hide, no fold into a stand-in. */
  panToggle(msg: Message, state: EdState): Effect[] {
    const id = msg.payload as string;
    const say = (on: boolean, name: string) =>
      `${name} ${on ? "hides" : "shows"}.`;
    if (id === "side")
      return this._commit(state, {
        sideOpen: !state.sideOpen,
        message: say(state.sideOpen, "The learn panel"),
      });
    if (id === "task")
      return this._commit(state, {
        taskOn: !state.taskOn,
        message: say(state.taskOn, "The exercise's card"),
      });
    if (id === "algo")
      return this._commit(state, {
        algoOn: !state.algoOn,
        message: say(state.algoOn, "The algorithm's demo"),
      });
    if (id === "sol")
      return this._commit(state, {
        solOpen: !state.solOpen,
        message: say(state.solOpen, "The solution"),
      });
    if (id === "lib")
      return this._commit(state, {
        libOpen: !state.libOpen,
        message: say(state.libOpen, "The library"),
      });
    return [];
  }

  /** The switcher of the panels is taken by its handle: it rides the pointer. */
  panDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "menu", x: null, y: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The card of the exercise is taken by its header: it rides the pointer. */
  taskDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "task", x: null, y: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The algorithm's window is taken by its header: it rides the pointer. */
  demoDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "demo", x: null, y: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The solution's window is taken by its header: it rides the pointer too. */
  solDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "sol", x: null, y: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The floating library is taken by its top strip: it rides the pointer. */
  libDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "lib", x: null, y: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** The library's edge is taken: the panel is drawn as wide as the drag. */
  libSize(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "libW", cx: null } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  /** A Function unfolds on the plot, or folds back into its block: its body
      stands in a dotted frame under the block, at its true size, and every
      Function of the body may unfold too, frame in frame. The button of a
      nested Function says where it stands, by the path above it. */
  pvToggle(msg: Message, state: EdState): Effect[] {
    const p = msg.payload as { id: string; path?: string[] } | string;
    const id = typeof p === "string" ? p : p.id;
    const path = typeof p === "string" ? [] : (p.path ?? []);
    const next = unfold(state.nodes, path, id);
    if (!next) return [];
    return this._commit(state, {
      nodes: next.nodes,
      message: next.on
        ? "The Function unfolds on the plot — its blocks stand in the dotted frame, at their true size."
        : "The Function folds back into its block.",
    });
  }

  /** The drawer's edge is taken: the panel is drawn to the pointer. */
  sideDown(_msg: Message, state: EdState): Effect[] {
    if (state.drag) return [];
    return [
      ...this._commit(state, { drag: { kind: "side" } }),
      dom.drag("dragMove", "#vp"),
    ];
  }

  clearAll(_msg: Message, state: EdState): Effect[] {
    // an exercise cannot stay on a cleared plot: it is left, and its address
    // with it — the URL and the plot stay telling the same truth
    const nav = !!state.exId && state.route !== "/";
    return this._commit(
      state,
      {
        nodes: [],
        edges: [],
        sel: NO_SEL,
        drag: null,
        fnPath: [],
        crumbBack: [],
        wiz: null,
        buildOn: false,
        buildIx: 0,
        ...(state.exId ? { exId: "", demoIx: 0, demoPlay: false } : {}),
        ...(nav ? { route: "/" } : {}),
        message: "Cleared. Add a node from the library on the top.",
      },
      nav ? [router.navigate("/")] : [],
    );
  }

  /** Every edit of the graph is saved as it happens; a reload brings it back. */
  _persist(state: EdState): Effect[] {
    // the whole program, the boards folded into their Functions — so a save
    // taken from inside a function still brings the whole scheme back
    const { nodes, edges } = this.topGraph(state);
    return [
      storage.save(
        KEY,
        JSON.stringify({
          nodes: nodes.map((n) => ({ ...n })),
          edges: edges.map((e) => ({ ...e })),
        }),
      ),
    ];
  }
}
