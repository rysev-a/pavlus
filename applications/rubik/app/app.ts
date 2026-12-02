// Rubik: a cube you turn with your fingers, drawn twice — as the diagram of
// circles and in 3D, with the geometry of the reference GIF (see the README):
// side by side on a wide screen, the circles above the cube on a phone. The app
// is pure: it turns the model (cube.ts), asks scene.ts for drawings, and returns
// them as effects.
import { Component, type Message } from "@pavlus/client";
import { canvasEffector as canvas } from "@pavlus/client/plugins/canvas";
import {
  type Camera3,
  canvas3dEffector as canvas3d,
  orbit,
} from "@pavlus/client/plugins/canvas3d";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import {
  apply,
  inverse,
  parseMove,
  type Sticker,
  scramble,
  solved,
} from "./cube.ts";
import {
  cameraOf,
  GIF,
  type Place,
  placeAt,
  ringsOps,
  sceneOf,
  swipeMove,
} from "./scene.ts";
import view from "./app.pavlus";

/** how many times bigger than the GIF the pictures are drawn (the page scales them to the screen) */
const SCALE = 2.5;
/** the frame of the GIF: on a wide screen the two canvases are side by side in it */
export const FRAME = { width: GIF.width * SCALE, height: GIF.height * SCALE };
/**
 * The canvas of the circles is at the left of the frame, as wide as puts the
 * diagram in its middle.
 */
export const RINGS = {
  width: 2 * Math.round(GIF.rings.x * SCALE),
  height: FRAME.height,
};
/**
 * The canvas of the cube is at the right of the frame. The 3D camera looks
 * at the middle of its canvas, so the canvas is as wide as puts that middle
 * where the cube of the GIF is.
 */
export const CUBE = {
  width: 2 * Math.round(FRAME.width - GIF.cube.x * SCALE),
  height: FRAME.height,
};

/** how long a quarter turn takes at speed 1, ms (shorter when many are queued): the pace of the GIF */
export const TURN_MS = 600;

/** how far a finger goes before it is a swipe, px of the canvas (about 15 on a phone) */
export const SWIPE = 20;

/**
 * What fingers on the 3D cube do:
 * - `drag`: any drag turns the view, and no layer
 * - `beside`: a swipe on the cube turns a layer, a drag beside it turns the view
 * - `fingers`: a swipe on the cube turns a layer, two fingers turn the view
 */
export type Controls = "drag" | "beside" | "fingers";

/** a button of the row that chooses the controls: an icon, with its meaning as the label */
export interface ControlButton {
  /** what the button sends, and the name of its icon */
  name: Controls;
  label: string;
  isOn: boolean;
}

/** a finger on the canvas of the cube, or the mouse with its button down */
export interface Finger {
  id: number;
  x: number;
  y: number;
}

/** what the fingers are doing: turning the view, starting a swipe, or nothing (more) */
export type Gesture =
  | { kind: "orbit" }
  | { kind: "swipe"; id: number; place: Place; x: number; y: number }
  | { kind: "idle" };

export interface RubikState {
  stickers: Sticker[];
  /** moves waiting their turn */
  queue: string[];
  /** the move in flight and how far it has got */
  turn: { name: string; t: number } | null;
  /** the next move to land is an undo: it takes the last move off the log */
  undoing: boolean;
  /** moves applied since the last reset, most recent last */
  log: string[];
  /** how fast the layers turn */
  speed: number;
  camera: Camera3;
  seed: number;
  controls: Controls;
  fingers: Finger[];
  gesture: Gesture;
  // what the template reads (worked out in code)
  speedLabel: string;
  controlModes: ControlButton[];
}

/** the speeds, in the order the button goes through them */
const SPEEDS = [
  { speed: 1, label: "1×" },
  { speed: 2, label: "2×" },
  { speed: 3, label: "3×" },
  { speed: 0.5, label: "½×" },
];

const CONTROLS: { name: Controls; label: string }[] = [
  { name: "drag", label: "Drag to look around" },
  {
    name: "beside",
    label: "Swipe a layer to turn it, drag beside the cube to look around",
  },
  {
    name: "fingers",
    label: "Swipe a layer to turn it, look around with two fingers",
  },
];

/** the fields that follow the choice of controls */
const controlsFor = (
  controls: Controls,
): Pick<RubikState, "controls" | "controlModes" | "fingers" | "gesture"> => ({
  controls,
  controlModes: CONTROLS.map((c) => ({ ...c, isOn: c.name === controls })),
  fingers: [],
  gesture: { kind: "idle" },
});

/** the solved cube at rest, seen the way the GIF shows it */
const fresh = (): Pick<
  RubikState,
  "stickers" | "queue" | "turn" | "undoing" | "log" | "camera"
> => ({
  stickers: solved(),
  queue: [],
  turn: null,
  undoing: false,
  log: [],
  camera: cameraOf(FRAME),
});

export const initialState = (controls: Controls = "beside"): RubikState => ({
  ...fresh(),
  speed: SPEEDS[0].speed,
  speedLabel: SPEEDS[0].label,
  seed: 20260101,
  ...controlsFor(controls),
});

/** the drawings of a state: 3D and the circles */
export function drawings(s: RubikState) {
  const m = s.turn ? parseMove(s.turn.name) : null;
  const turn = s.turn && m ? { move: m, t: ease(s.turn.t) } : null;
  return [
    canvas3d.render("#cube", sceneOf(s.stickers, turn, s.camera), CUBE),
    canvas.draw("#rings", ringsOps(s.stickers, turn, RINGS)),
  ];
}

/** slow in, slow out: a move starts and lands softly */
const ease = (t: number): number => t * t * (3 - 2 * t);

/** the next state after `ms` of animation: starts the next move, advances it, lands it */
export function step(s: RubikState, ms: number): RubikState | null {
  if (!s.turn && s.queue.length === 0) return null;
  let { stickers, queue, turn, log, undoing } = s;
  if (!turn) {
    turn = { name: queue[0], t: 0 };
    queue = queue.slice(1);
  }
  // a long queue turns faster so a scramble does not take half a minute
  const hurry = 1 + Math.min(queue.length, 20) / 5;
  const t = turn.t + (ms * s.speed * hurry) / TURN_MS;
  if (t >= 1) {
    stickers = apply(stickers, turn.name);
    log = undoing ? log.slice(0, -1) : [...log, turn.name];
    undoing = false;
    turn = null;
  } else turn = { name: turn.name, t };
  return { ...s, stickers, queue, turn, log, undoing };
}

const isBusy = (s: RubikState): boolean =>
  s.turn !== null || s.queue.length > 0;

/** what a finger that has just come down starts, `fingers` being all that are down */
function gestureOf(s: RubikState, fingers: Finger[]): Gesture {
  if (s.controls === "drag") return { kind: "orbit" };
  if (fingers.length > 1)
    return s.controls === "fingers" ? { kind: "orbit" } : s.gesture;
  const { id, x, y } = fingers[0];
  const place = placeAt(s.camera, CUBE, x, y);
  if (place) return { kind: "swipe", id, place, x, y };
  return { kind: s.controls === "beside" ? "orbit" : "idle" };
}

class Rubik extends Component<RubikState> {
  view = view;

  /** every store write answers with the states before and after: the view diffs them */
  paint(msg: Message) {
    const { prev, next } = msg.payload as {
      prev: RubikState;
      next: RubikState;
    };
    return [DomPlugin.update(view.diff(prev, next))];
  }

  mounted(_msg: Message, s: RubikState) {
    return [
      canvas.size("#rings", RINGS.width, RINGS.height),
      canvas.size("#cube", CUBE.width, CUBE.height),
      canvas.pointer("mouse", "#cube", "mouse"),
      canvas.frames("loop", "tick"),
      time.now("seeded"),
      ...drawings(s),
    ];
  }

  /** the clock decides how the next scramble goes */
  seeded(msg: Message) {
    return [store.set("seed", msg.payload as number)];
  }

  /** the next of the speeds */
  speed(_msg: Message, s: RubikState) {
    const at = SPEEDS.findIndex((v) => v.speed === s.speed);
    const { speed, label } = SPEEDS[(at + 1) % SPEEDS.length];
    return [store.merge({ speed, speedLabel: label })];
  }

  /** what fingers on the cube do */
  control(msg: Message) {
    const mode = CONTROLS.find((c) => c.name === msg.payload);
    return mode ? [store.merge(controlsFor(mode.name))] : [];
  }

  /** mix the cube, once the moves before it are done */
  scramble(_msg: Message, s: RubikState) {
    if (isBusy(s)) return [];
    const [queue, seed] = scramble(s.seed);
    return [store.merge({ queue, seed })];
  }

  /** back to the solved cube and the view it started with, instantly */
  reset(_msg: Message, s: RubikState) {
    const first = fresh();
    return [store.merge(first), ...drawings({ ...s, ...first })];
  }

  /** undo: queue the inverse of the last move */
  undo(_msg: Message, s: RubikState) {
    const last = s.log[s.log.length - 1];
    if (!last || isBusy(s)) return [];
    // the inverse goes on the queue, and takes the original off the log once it lands
    return [store.merge({ queue: [inverse(last)], undoing: true })];
  }

  tick(msg: Message, s: RubikState) {
    const dt = Math.min((msg.payload as { dt: number }).dt, 50);
    const next = step(s, dt);
    if (!next) return [];
    const { stickers, queue, turn, undoing, log } = next;
    return [
      store.merge({ stickers, queue, turn, undoing, log }),
      ...drawings(next),
    ];
  }

  /** fingers (or the mouse) on the canvas of the cube: see `Controls` */
  mouse(msg: Message, s: RubikState) {
    const p = msg.payload as {
      type: string;
      x: number;
      y: number;
      down: boolean;
      pointer: number;
      primary: boolean;
    };
    const finger: Finger = { id: p.pointer, x: p.x, y: p.y };
    if (p.type === "pointerdown") {
      // the first finger of a touch starts afresh, whatever was left of the last one
      const fingers = p.primary
        ? [finger]
        : [...s.fingers.filter((f) => f.id !== finger.id), finger];
      return [store.merge({ fingers, gesture: gestureOf(s, fingers) })];
    }
    const was = s.fingers.find((f) => f.id === finger.id);
    if (!was) return [];
    if (p.type !== "pointermove" || !p.down) {
      const fingers = s.fingers.filter((f) => f !== was);
      const gesture: Gesture = fingers.length ? s.gesture : { kind: "idle" };
      return [store.merge({ fingers, gesture })];
    }
    const fingers = s.fingers.map((f) => (f === was ? finger : f));
    if (s.gesture.kind === "orbit") {
      // the view follows the middle of the fingers
      const n = fingers.length;
      const camera = orbit(s.camera, (p.x - was.x) / n, (p.y - was.y) / n);
      return [
        store.merge({ camera, fingers }),
        ...drawings({ ...s, camera, fingers }),
      ];
    }
    if (s.gesture.kind === "swipe" && s.gesture.id === finger.id) {
      const { place, x, y } = s.gesture;
      const [dx, dy] = [p.x - x, p.y - y];
      if (Math.hypot(dx, dy) >= SWIPE)
        // one swipe, one move: the rest of it does nothing
        return [
          store.merge({
            fingers,
            gesture: { kind: "idle" },
            queue: [...s.queue, swipeMove(s.camera, CUBE, place, dx, dy)],
          }),
        ];
    }
    return [store.merge({ fingers })];
  }
}

export const rubik = new Rubik();
