// The wizard: it walks one step of a solution's build, lighting up the very
// thing each beat is about — a family tab, a library tile, the empty spot a
// block will land on, a port, a block — and says why, in words pinned near
// the light. No drawn cursor: the light falls on the element itself, so it
// cannot miss.

import {
  CATEGORIES,
  type GNode,
  inAt,
  type Kind,
  outAt,
  SPECS,
  titleOf,
  type Vp,
} from "../../core/model.ts";
import type { BuildStep } from "./ex-kit.ts";
import { EXERCISES } from "./exercises.ts";

/** The words the wizard says, pinned near the thing it lights up. */
export interface WizTip {
  /** where the words sit, as a style */
  style: string;
  text: string;
}

/** The thing on the plot the wizard outlines this beat: a whole block (""),
    an output port ("out"), an input port ("in" — the slot says which), or
    the empty spot a new block would land on ("spot", with its place). */
export interface WizMark {
  part: "" | "out" | "in" | "spot";
  /** the block the mark belongs to ("" for a spot: nothing there yet) */
  id: string;
  slot: number;
  /** the place and size of the spot, in the world's coordinates */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  /** the name the spot's ghost wears */
  title?: string;
}

/** What the wizard shows now: whether it walks, which library tile it lights,
    what it outlines on the plot, and what it says. */
export interface WizView {
  on: boolean;
  tip: WizTip | null;
  /** the kind of the library tile to light up ("" when none) */
  hot: string;
  /** the thing on the plot to outline (null: nothing this beat) */
  mark: WizMark | null;
}

export const NO_WIZ: WizView = { on: false, tip: null, hot: "", mark: null };

/** How many heart-beats the wizard spends on a step: three to place a block
    (the family, the tile, the spot on the plot), two per wire (the output it
    starts at, the input it lands on), one to say what else happens. */
export const wizPhasesOf = (step: BuildStep): number =>
  step.add?.length ? 3 : step.wires?.length ? step.wires.length * 2 : 1;

/** What the wizard shows for the step the build stands on. Pure: the plot's
    pixels are worked out from the view alone, no window is read. */
export const wizOf = (s: {
  wiz: { phase: number } | null;
  buildOn: boolean;
  exId: string;
  buildIx: number;
  vp: Vp;
  nodes: GNode[];
  sideOpen: boolean;
  sideW: number;
}): WizView => {
  if (!s.wiz || !s.buildOn) return NO_WIZ;
  const ex = EXERCISES.find((x) => x.id === s.exId);
  const steps = ex?.build ?? [];
  if (!steps.length || s.buildIx >= steps.length) return NO_WIZ;
  const step = steps[s.buildIx]!;
  const ph = s.wiz.phase;
  if (ph >= wizPhasesOf(step)) return NO_WIZ;
  const at = (x: number, y: number): string =>
    `left:${Math.round((x - s.vp.x) * s.vp.z)}px;top:${Math.round((y - s.vp.y) * s.vp.z)}px`;
  const above = (x: number, y: number, text: string): WizTip => ({
    style: `${at(x, y)};transform: translate(-50%, calc(-100% - 18px))`,
    text,
  });
  // the library stands at the left, vertically centred: the words pin just
  // right of it, where the family's tiles open
  const pinned = (left: number, top: string, text: string): WizTip => ({
    style: `left:${left}px;top:${top}`,
    text,
  });
  const libL = (s.sideOpen ? s.sideW : 44) + 12;
  const catOf = (k: Kind): { name: string; label: string } | null => {
    for (const c of CATEGORIES) {
      const it = c.items.find((i) => i.k === k);
      if (it) return { name: c.name, label: it.label };
    }
    return null;
  };
  // placing a block: the family, then the tile, then the spot on the plot
  if (step.add?.length) {
    const n = step.add[0]!;
    const cat = catOf(n.kind);
    if (ph === 0)
      return {
        on: true,
        hot: n.kind,
        mark: null,
        tip: pinned(
          libL + 130,
          "calc(50% - 96px)",
          `The ${cat?.name ?? "library"} family holds the ${cat?.label ?? SPECS[n.kind].title}.`,
        ),
      };
    if (ph === 1)
      return {
        on: true,
        hot: n.kind,
        mark: null,
        tip: pinned(
          libL + 130,
          "calc(50% - 44px)",
          `Take the ${cat?.label ?? SPECS[n.kind].title} — press it, or drag it onto the plot.`,
        ),
      };
    const spec = SPECS[n.kind];
    return {
      on: true,
      hot: n.kind,
      mark: {
        part: "spot",
        id: "",
        slot: 0,
        x: n.x,
        y: n.y,
        w: spec.w,
        h: spec.h,
        title: spec.title,
      },
      tip: above(n.x + spec.w / 2, n.y + spec.h / 2, step.why),
    };
  }
  // drawing a wire: from the output it starts at, to the input it lands on
  if (step.wires?.length) {
    const w = step.wires[Math.floor(ph / 2)]!;
    const from = s.nodes.find((m) => m.id === w.from);
    const to = s.nodes.find((m) => m.id === w.to);
    if (!from || !to) return NO_WIZ;
    if (ph % 2 === 1) {
      const p = inAt(to, w.slot);
      return {
        on: true,
        hot: "",
        mark: { part: "in", id: to.id, slot: w.slot },
        tip: above(p.x, p.y, step.why),
      };
    }
    const p = outAt(from);
    return {
      on: true,
      hot: "",
      mark: { part: "out", id: from.id, slot: 0 },
      tip: above(p.x, p.y, `Drag a wire from ${titleOf(from)}.`),
    };
  }
  // stepping into a Function, or taking a block away: the block it means
  const mark = step.enter ?? step.remove?.[0];
  if (mark) {
    const n = s.nodes.find((m) => m.id === mark);
    if (!n) return NO_WIZ;
    const spec = SPECS[n.kind];
    return {
      on: true,
      hot: "",
      mark: { part: "", id: n.id, slot: 0 },
      tip: above(n.x + spec.w / 2, n.y + spec.h / 2, step.why),
    };
  }
  if (step.exit)
    return {
      on: true,
      hot: "",
      mark: null,
      tip: {
        style: "left:50%;top:34%;transform: translate(-50%, -50%)",
        text: step.why,
      },
    };
  return NO_WIZ;
};
