// The help page: plays the steps of steps.ts. Every step has a progress the
// clock moves and the slider sets; the rest is choosing a circle, a move, a dot.
import { Component, type Message } from "@pavlus/client";
import { canvasEffector as canvas } from "@pavlus/client/plugins/canvas";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { apply, solved } from "../cube.ts";
import {
  type Choice,
  dotAt,
  hasFace,
  longest,
  MOVES,
  pictureOf,
  STAGE,
  STEPS,
  slantest,
  VIEWS,
  type View,
} from "./steps.ts";
import view from "./help.pavlus";

/** how long a finished picture of a loop stays before it starts again, ms */
export const HOLD_MS = 600;
/** the slider goes from 0 to this */
export const SLIDER = 1000;

export interface HelpState extends Choice {
  step: number;
  /** how long the step has played, ms */
  ms: number;
  playing: boolean;
  // what the template reads (worked out in code)
  title: string;
  text: string;
  counter: string;
  lines: { id: number; text: string }[];
  slider: number;
  playLabel: string;
  isFirst: boolean;
  isLast: boolean;
  hasCircles: boolean;
  hasMoves: boolean;
  hasViews: boolean;
  ringALabel: string;
  ringBLabel: string;
  moves: { name: string; label: string; isOn: boolean }[];
  views: { name: View; label: string; isOn: boolean }[];
}

/** turns one face: not a middle slice, not the whole cube */
const isFaceMove = (name: string): boolean => hasFace(name) && name !== "y";

/** the dot a step follows until another is chosen */
const firstDot = (step: number, stickers: Choice["stickers"], move: string) =>
  (STEPS[step].pick === "face" ? slantest : longest)(stickers, move);

type Core = Choice & Pick<HelpState, "step" | "ms" | "playing">;

const progress = (s: Core): number => Math.min(1, s.ms / STEPS[s.step].ms);
const RADII = ["5,5u", "4,5u", "3,5u"];

/** the whole state from what matters in it */
function shown(s: Core): HelpState {
  const step = STEPS[s.step];
  const p = progress(s);
  return {
    ...s,
    title: step.title,
    text: step.text,
    counter: `${s.step + 1} / ${STEPS.length}`,
    lines: pictureOf(s.step, p, s).lines.map((text, id) => ({ id, text })),
    slider: Math.round(p * SLIDER),
    playLabel: s.playing ? "Пауза" : p >= 1 ? "Ещё раз" : "Смотреть",
    isFirst: s.step === 0,
    isLast: s.step === STEPS.length - 1,
    hasCircles: step.pick === "circles",
    hasMoves: step.pick !== undefined && step.pick !== "circles",
    hasViews: step.view !== undefined,
    ringALabel: `r₁ = ${RADII[s.ringA]}`,
    ringBLabel: `r₂ = ${RADII[s.ringB]}`,
    // the steps about the dots of a face have only the moves that turn one
    moves: MOVES.filter((m) => step.pick !== "face" || isFaceMove(m.name)).map(
      (m) => ({ ...m, isOn: m.name === s.move }),
    ),
    views: VIEWS.map((v) => ({ ...v, isOn: v.name === s.view })),
  };
}

export const initialState = (): HelpState =>
  shown({
    step: 0,
    ms: 0,
    playing: true,
    ringA: 1,
    ringB: 1,
    move: "U",
    dot: longest(solved(), "U"),
    view: "all",
    stickers: solved(),
  });

export const drawing = (s: HelpState) =>
  canvas.draw("#stage", pictureOf(s.step, progress(s), s).ops);

/** the state after a change, written and drawn */
function change(s: HelpState, by: Partial<Core>) {
  const next = shown({ ...s, ...by });
  return [store.merge({ ...next }), drawing(next)];
}

/** the step from its beginning, with a solved cube */
function start(s: HelpState, to: number): Partial<Core> {
  const step = Math.max(0, Math.min(STEPS.length - 1, to));
  const { pick, view } = STEPS[step];
  const move = pick === "face" && !isFaceMove(s.move) ? "U" : s.move;
  return {
    step,
    ms: 0,
    playing: true,
    stickers: solved(),
    move,
    dot: firstDot(step, solved(), move),
    view: view === "face" && !hasFace(move) ? "moving" : (view ?? s.view),
  };
}

class Help extends Component<HelpState> {
  view = view;

  paint(msg: Message) {
    const { prev, next } = msg.payload as { prev: HelpState; next: HelpState };
    return [DomPlugin.update(view.diff(prev, next))];
  }

  mounted(_msg: Message, s: HelpState) {
    return [
      canvas.size("#stage", STAGE.width, STAGE.height),
      canvas.pointer("finger", "#stage", "touch"),
      canvas.frames("loop", "tick"),
      drawing(s),
    ];
  }

  tick(msg: Message, s: HelpState) {
    if (!s.playing) return [];
    const { ms, loop } = STEPS[s.step];
    const now = s.ms + Math.min((msg.payload as { dt: number }).dt, 50);
    if (!loop) return change(s, { ms: Math.min(now, ms), playing: now < ms });
    if (now < ms + HOLD_MS) return change(s, { ms: now });
    // the last step goes on from where the move has taken the cube
    const on = s.step === STEPS.length - 1;
    return change(s, {
      ms: 0,
      ...(on ? { stickers: apply(s.stickers, s.move) } : {}),
    });
  }

  next(_msg: Message, s: HelpState) {
    return change(s, start(s, s.step + 1));
  }

  back(_msg: Message, s: HelpState) {
    return change(s, start(s, s.step - 1));
  }

  play(_msg: Message, s: HelpState) {
    if (s.playing) return change(s, { playing: false });
    return change(s, { playing: true, ms: progress(s) >= 1 ? 0 : s.ms });
  }

  /** the slider: the step stops where it is put */
  seek(msg: Message, s: HelpState) {
    const p = Number(msg.event?.value ?? 0) / SLIDER;
    return change(s, { ms: p * STEPS[s.step].ms, playing: false });
  }

  ringA(_msg: Message, s: HelpState) {
    return change(s, { ringA: (s.ringA + 1) % 3 });
  }

  ringB(_msg: Message, s: HelpState) {
    return change(s, { ringB: (s.ringB + 1) % 3 });
  }

  move(msg: Message, s: HelpState) {
    const move = MOVES.find((m) => m.name === msg.payload)?.name;
    if (!move) return [];
    // the cube of the last step stays as it is mixed: only the next move changes
    return change(s, {
      move,
      ms: 0,
      playing: true,
      dot: firstDot(s.step, s.stickers, move),
      // a middle slice has no face to show alone
      view: s.view === "face" && !hasFace(move) ? "moving" : s.view,
    });
  }

  /** which dots to show */
  show(msg: Message, s: HelpState) {
    const view = VIEWS.find((v) => v.name === msg.payload)?.name;
    if (!view || (view === "face" && !hasFace(s.move))) return [];
    return change(s, { view });
  }

  /** a tap on the picture chooses the dot to follow */
  touch(msg: Message, s: HelpState) {
    const p = msg.payload as { type: string; x: number; y: number };
    const { pick } = STEPS[s.step];
    if (p.type !== "pointerdown" || (pick !== "dot" && pick !== "face"))
      return [];
    const dot = dotAt(s.step, s, p.x, p.y);
    return dot === null ? [] : change(s, { dot, ms: 0, playing: true });
  }
}

export const help = new Help();
