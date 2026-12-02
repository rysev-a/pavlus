// Rubik: a cube you can turn, drawn twice — as the diagram of circles and in 3D,
// like the reference GIF (see the README): side by side on a wide screen, the
// circles above the cube on a phone. On its own the app plays the film of that
// GIF: a mixed cube is solved in 35 moves and then turns round once, slowly, over
// and over. The app is pure: it turns the model (cube.ts), asks scene.ts for
// drawings, and returns them as effects.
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
  applyAll,
  FACES,
  inverse,
  isSolved,
  parseMove,
  scramble,
  type Sticker,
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

/** how many times bigger than the GIF the film is drawn */
const SCALE = 2.5;
/** the frame of the film on a wide screen, the two canvases side by side in it */
export const FILM = { width: GIF.width * SCALE, height: GIF.height * SCALE };
/**
 * The canvas of the circles is at the left of the frame, as wide as puts the
 * diagram in its middle.
 */
export const RINGS = {
  width: 2 * Math.round(GIF.rings.x * SCALE),
  height: FILM.height,
};
/**
 * The canvas of the cube is at the right of the frame. The 3D camera looks
 * at the middle of its canvas, so the canvas is as wide as puts that middle
 * where the cube of the GIF is.
 */
export const CUBE = {
  width: 2 * Math.round(FILM.width - GIF.cube.x * SCALE),
  height: FILM.height,
};

/** how long a quarter turn asked by a button takes, ms (shorter when many are queued) */
export const TURN_MS = 260;
/** how long a quarter turn of the film takes, ms: three times the GIF's 0.6 s */
export const FILM_TURN_MS = 1800;
/** the film rests between two moves, and longer on its first frame, on the solved cube, and at its end */
export const FILM_REST_MS = 300;
export const FILM_PAUSE_MS = 2100;
export const FILM_END_MS = 1500;

/** the moves of the GIF, read off its frames: these 35 solve the cube… */
export const FILM_SOLVE =
  "L S L B D' F D' R F' R U B' L' S M' B' R' B M S' U' M U S U F M' U F' R U F' R' U' M".split(
    " ",
  );
/** …and then the solved cube turns round once */
export const FILM_SPIN = ["y'", "y'", "y'", "y'"];
export const FILM_MOVES = [...FILM_SOLVE, ...FILM_SPIN];

/** the first frame of the film: the cube its moves solve */
export const filmStart = (): Sticker[] =>
  applyAll(solved(), [...FILM_SOLVE].reverse().map(inverse));

export interface MoveButton {
  name: string;
  label: string;
}

/** one of a row of buttons of which one is on */
export interface ChoiceButton {
  /** what the button sends */
  name: string;
  label: string;
  isOn: boolean;
}

/**
 * What fingers on the 3D cube do:
 * - `drag`: any drag turns the view; the layers turn with the buttons only
 * - `beside`: a swipe on the cube turns a layer, a drag beside it turns the view
 * - `fingers`: a swipe on the cube turns a layer, two fingers turn the view
 */
export type Controls = "drag" | "beside" | "fingers";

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

export interface Film {
  /** playing */
  on: boolean;
  /** the next move of the film, or null once the cube has left the film (a button turned it) */
  at: number | null;
  /** how much longer the cube rests before that move, ms */
  wait: number;
}

export interface RubikState {
  stickers: Sticker[];
  /** moves waiting their turn */
  queue: string[];
  /** the move in flight, how far it has got, and whether it is a slow move of the film */
  turn: { name: string; t: number; slow: boolean } | null;
  /** the next move to land is an undo: it takes the last move off the log */
  undoing: boolean;
  film: Film;
  /** how fast the film plays: 1 is the slow pace it starts with */
  speed: number;
  camera: Camera3;
  seed: number;
  controls: Controls;
  fingers: Finger[];
  gesture: Gesture;
  /** moves applied since the last reset, most recent last */
  log: string[];
  // what the template reads (worked out in code)
  moves: MoveButton[];
  speeds: ChoiceButton[];
  controlModes: ChoiceButton[];
  hint: string;
  playLabel: string;
  count: number;
  history: string;
  status: string;
  isSolved: boolean;
  isBusy: boolean;
}

const BUTTONS: MoveButton[] = FACES.flatMap((f) => [
  { name: f, label: f },
  { name: `${f}'`, label: `${f}′` },
]);

const SPEEDS = [
  { name: "0.5", label: "½×" },
  { name: "1", label: "1×" },
  { name: "2", label: "2×" },
  { name: "3", label: "3×" },
];

const speedsFor = (speed: number): ChoiceButton[] =>
  SPEEDS.map((b) => ({ ...b, isOn: Number(b.name) === speed }));

const CONTROLS: { name: Controls; label: string; hint: string }[] = [
  {
    name: "drag",
    label: "Drag",
    hint: "Drag to look around, turn layers with the buttons",
  },
  {
    name: "beside",
    label: "Swipe + beside",
    hint: "Swipe a layer to turn it, drag beside the cube to look around",
  },
  {
    name: "fingers",
    label: "Swipe + 2 fingers",
    hint: "Swipe a layer to turn it, look around with two fingers",
  },
];

/** the fields that follow the choice of controls */
const controlsFor = (
  controls: Controls,
): Pick<
  RubikState,
  "controls" | "controlModes" | "hint" | "fingers" | "gesture"
> => ({
  controls,
  controlModes: CONTROLS.map(({ name, label }) => ({
    name,
    label,
    isOn: name === controls,
  })),
  hint: CONTROLS.find((c) => c.name === controls)?.hint ?? "",
  fingers: [],
  gesture: { kind: "idle" },
});

/** how far a finger goes before it is a swipe, px of the canvas (about 12 on a phone) */
export const SWIPE = 28;

/** the fields the template shows */
function shown(
  s: Pick<RubikState, "stickers" | "queue" | "turn" | "log" | "film">,
): Pick<
  RubikState,
  "count" | "history" | "status" | "isSolved" | "isBusy" | "playLabel"
> {
  const done = isSolved(s.stickers);
  const busy = s.turn !== null || s.queue.length > 0;
  const last = s.log.slice(-18).join(" ");
  return {
    count: s.log.length,
    history: s.log.length > 18 ? `… ${last}` : last,
    isSolved: done,
    // the film may be interrupted at any time; a queue of the buttons may not
    isBusy: busy && !s.film.on,
    playLabel: s.film.on ? "Pause" : "Play",
    status: s.film.on
      ? `Playing: move ${s.film.at ?? 0} of ${FILM_MOVES.length}`
      : busy
        ? `Turning… ${s.queue.length + (s.turn ? 1 : 0)} left`
        : done
          ? "Solved"
          : "Your turn",
  };
}

/** the cube on the first frame of the film, about to play */
function filmState(): Pick<
  RubikState,
  "stickers" | "queue" | "turn" | "undoing" | "log" | "film"
> {
  return {
    stickers: filmStart(),
    queue: [],
    turn: null,
    undoing: false,
    log: [],
    film: { on: true, at: 0, wait: FILM_PAUSE_MS },
  };
}

/** The app starts with the film playing. */
export function initialState(): RubikState {
  const base = filmState();
  return {
    ...base,
    speed: 1,
    camera: cameraOf(FILM),
    seed: 20260101,
    ...controlsFor("drag"),
    moves: BUTTONS,
    speeds: speedsFor(1),
    ...shown(base),
  };
}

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

/** how long the film rests before its move number `at` */
const restBefore = (at: number): number =>
  at === 0 || at === FILM_SOLVE.length
    ? FILM_PAUSE_MS
    : at === FILM_MOVES.length
      ? FILM_END_MS
      : FILM_REST_MS;

/** the film between two moves: it rests, then starts its next move — or, at its end, starts over */
function roll(s: RubikState, ms: number): RubikState {
  const at = s.film.at ?? 0;
  const wait = s.film.wait - ms * s.speed;
  if (wait > 0) return { ...s, film: { ...s.film, wait } };
  if (at >= FILM_MOVES.length) {
    const first = filmState();
    return { ...s, ...first, ...shown(first) };
  }
  const next = {
    stickers: s.stickers,
    queue: s.queue,
    log: s.log,
    turn: { name: FILM_MOVES[at], t: 0, slow: true },
    film: { on: true, at: at + 1, wait: restBefore(at + 1) },
  };
  return { ...s, ...next, ...shown(next) };
}

/** the next state after `ms` of animation: starts the next move, advances it, lands it */
export function step(s: RubikState, ms: number): RubikState | null {
  if (!s.turn && s.queue.length === 0) return s.film.on ? roll(s, ms) : null;
  let { stickers, queue, turn, log, undoing } = s;
  if (!turn) {
    turn = { name: queue[0], t: 0, slow: false };
    queue = queue.slice(1);
  }
  const t =
    turn.t +
    (turn.slow && queue.length === 0
      ? (ms * s.speed) / FILM_TURN_MS
      : // a move asked by hand does not wait for a slow one of the film, and a long queue turns faster so a scramble does not take half a minute
        (ms * (1 + Math.min(queue.length, 20) / 5)) / TURN_MS);
  if (t >= 1) {
    stickers = apply(stickers, turn.name);
    log = undoing ? log.slice(0, -1) : [...log, turn.name];
    undoing = false;
    turn = null;
  } else turn = { ...turn, t };
  const next = { stickers, queue, turn, log, film: s.film };
  return { ...s, ...next, undoing, ...shown(next) };
}

/** a button took the cube over: the film stops, and playing it again starts from its first frame */
const OFF: Film = { on: false, at: null, wait: 0 };

/** a move asked by hand, with a button or a swipe */
function ask(s: RubikState, name: string) {
  if (!parseMove(name)) return [];
  const queue = [...s.queue, name];
  return [
    store.merge({ queue, film: OFF, ...shown({ ...s, queue, film: OFF }) }),
  ];
}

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

  /** play / pause the film. A pause lets the move in flight land. */
  play(_msg: Message, s: RubikState) {
    if (s.film.on) {
      const film = { ...s.film, on: false };
      return [store.merge({ film, ...shown({ ...s, film }) })];
    }
    if (s.film.at === null) {
      // the cube left the film: it starts over from its first frame
      const first = filmState();
      const next = { ...s, ...first, ...shown(first) };
      return [store.merge({ ...first, ...shown(first) }), ...drawings(next)];
    }
    const film = { ...s.film, on: true };
    return [store.merge({ film, ...shown({ ...s, film }) })];
  }

  /** how fast the film plays */
  speed(msg: Message) {
    const speed = Number(msg.payload);
    if (!SPEEDS.some((b) => Number(b.name) === speed)) return [];
    return [store.merge({ speed, speeds: speedsFor(speed) })];
  }

  /** a move button */
  turn(msg: Message, s: RubikState) {
    return ask(s, msg.payload as string);
  }

  /** what fingers on the cube do */
  control(msg: Message) {
    const mode = CONTROLS.find((c) => c.name === msg.payload);
    return mode ? [store.merge(controlsFor(mode.name))] : [];
  }

  scramble(_msg: Message, s: RubikState) {
    const [moves, seed] = scramble(s.seed);
    const queue = [...s.queue, ...moves];
    return [
      store.merge({
        queue,
        seed,
        film: OFF,
        ...shown({ ...s, queue, film: OFF }),
      }),
    ];
  }

  /** back to the solved cube and the view it started with, instantly */
  reset(_msg: Message, s: RubikState) {
    const base = {
      stickers: solved(),
      queue: [],
      turn: null,
      undoing: false,
      log: [],
      film: OFF,
      camera: cameraOf(FILM),
    };
    const next = { ...s, ...base, ...shown(base) };
    return [store.merge({ ...base, ...shown(base) }), ...drawings(next)];
  }

  /** undo: queue the inverse of the last move */
  undo(_msg: Message, s: RubikState) {
    const last = s.log[s.log.length - 1];
    if (!last || s.turn || s.queue.length) {
      // nothing to undo right now; it still takes the cube from the film
      return s.film.on
        ? [store.merge({ film: OFF, ...shown({ ...s, film: OFF }) })]
        : [];
    }
    // the inverse goes on the queue, and takes the original off the log once it lands
    const queue = [inverse(last)];
    return [
      store.merge({
        queue,
        undoing: true,
        film: OFF,
        ...shown({ ...s, queue, film: OFF }),
      }),
    ];
  }

  tick(msg: Message, s: RubikState) {
    const dt = Math.min((msg.payload as { dt: number }).dt, 50);
    const next = step(s, dt);
    if (!next) return [];
    const write = store.merge({
      stickers: next.stickers,
      queue: next.queue,
      turn: next.turn,
      undoing: next.undoing,
      film: next.film,
      log: next.log,
      count: next.count,
      history: next.history,
      status: next.status,
      isSolved: next.isSolved,
      isBusy: next.isBusy,
      playLabel: next.playLabel,
    });
    // while the film only rests, the picture stays as it is
    const still = next.stickers === s.stickers && !next.turn && !s.turn;
    return still ? [write] : [write, ...drawings(next)];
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
          store.merge({ fingers, gesture: { kind: "idle" } }),
          ...ask(s, swipeMove(s.camera, CUBE, place, dx, dy)),
        ];
    }
    return [store.merge({ fingers })];
  }
}

export const rubik = new Rubik();
