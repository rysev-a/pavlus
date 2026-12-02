// The pure app: messages in, effects and state out. No DOM, no canvas.
import type { Message } from "@pavlus/client";
import { describe, expect, it } from "vitest";
import { isSolved, solved } from "../app/cube.ts";
import {
  CUBE,
  drawings,
  FILM,
  FILM_END_MS,
  FILM_MOVES,
  FILM_PAUSE_MS,
  FILM_SOLVE,
  FILM_TURN_MS,
  filmStart,
  initialState as filmState,
  RINGS,
  type RubikState,
  rubik,
  SWIPE,
  step,
  TURN_MS,
} from "../app/app.ts";
import { GIF } from "../app/scene.ts";
import { GIF_MOVES, GIF_REST_FRAMES, GIF_STATES } from "./gif.fixture.ts";

const msg = (id: string, payload?: unknown): Message => ({ id, payload });
const handler = (name: string) =>
  (rubik as unknown as Record<string, (m: Message, s: unknown) => any[]>)[name];
/** the state changes of the store effects (merge and root-level set) as one object */
const merged = (effects: any[]) =>
  Object.assign(
    {},
    ...effects
      .filter((e) => e.plugin === "store")
      .map((e) => (e.type === "merge" ? e.value : { [e.path]: e.value })),
  );

/** the cube in hand: solved, the film off (what Reset gives) */
const initialState = (): RubikState => ({
  ...filmState(),
  ...merged(handler("reset")(msg("reset"), filmState())),
});
/** the colours of a cube, place by place in the order of `solved()`, as the fixture writes them */
const read = (s: RubikState): string => {
  const at = new Map(s.stickers.map((k) => [`${k.p}|${k.n}`, k.c]));
  return solved()
    .map((k) => at.get(`${k.p.map((v) => v + 0)}|${k.n.map((v) => v + 0)}`))
    .join("");
};

describe("the film of the GIF", () => {
  it("plays the moves read off the GIF", () => {
    expect(FILM_MOVES).toEqual(GIF_MOVES);
    expect(FILM_MOVES).toHaveLength(39);
    expect(GIF_STATES).toHaveLength(40);
    expect(GIF_REST_FRAMES).toHaveLength(40);
  });

  it("starts on the first frame of the GIF and goes through every one of its 40 states, in order", () => {
    let s = filmState();
    expect(s.film).toEqual({ on: true, at: 0, wait: FILM_PAUSE_MS });
    expect(read(s)).toBe(GIF_STATES[0]);
    expect(isSolved(s.stickers)).toBe(false);
    const seen = [read(s)];
    for (let i = 0; i < 200000 && seen.length < 40; i++) {
      const next = step(s, 16) as RubikState;
      if (s.turn && !next.turn) seen.push(read(next));
      s = next;
    }
    expect(seen).toEqual(GIF_STATES);
    expect(s.log).toEqual(GIF_MOVES);
    // solved after the 35 moves, and still solved after turning round once
    expect(isSolved(filmStart())).toBe(false);
    expect(seen[FILM_SOLVE.length]).toBe(read(initialState()));
    expect(seen[39]).toBe(seen[35]);
    expect(s.isSolved).toBe(true);
    expect(s.status).toBe("Playing: move 39 of 39");
  });

  it("is slow: a move takes three times the GIF's 0.6 s, with a rest after it", () => {
    let s = filmState();
    let ms = 0;
    const until = (test: (s: RubikState) => boolean) => {
      for (let i = 0; i < 100000 && !test(s); i++) {
        s = step(s, 10) as RubikState;
        ms += 10;
      }
    };
    until((x) => x.turn !== null);
    expect(ms).toBe(FILM_PAUSE_MS);
    expect(s.turn).toEqual({ name: "L", t: 0, slow: true });
    ms = 0;
    until((x) => x.turn === null);
    // to within one step of the clock
    expect(Math.abs(ms - FILM_TURN_MS)).toBeLessThanOrEqual(10);
    expect(FILM_TURN_MS).toBe(3 * 600);
    expect(FILM_TURN_MS).toBeGreaterThan(6 * TURN_MS);
    ms = 0;
    until((x) => x.turn !== null);
    expect(ms).toBeGreaterThan(0);
    expect(s.turn?.name).toBe("S");
  });

  it("starts over after its last frame", () => {
    let s = filmState();
    for (let i = 0; i < 200000 && s.log.length < 39; i++)
      s = step(s, 16) as RubikState;
    expect(s.film.at).toBe(39);
    expect(s.film.wait).toBe(FILM_END_MS);
    for (let i = 0; i < 1000 && s.log.length; i++)
      s = step(s, 16) as RubikState;
    expect(s.film).toEqual({ on: true, at: 0, wait: FILM_PAUSE_MS });
    expect(read(s)).toBe(GIF_STATES[0]);
    expect(s.turn).toBeNull();
  });

  it("every frame of a move redraws the two pictures; a rest redraws nothing", () => {
    let s = filmState();
    const rest = handler("tick")(msg("tick", { dt: 16 }), s);
    expect(rest.filter((e: any) => e.plugin !== "store")).toEqual([]);
    for (let i = 0; i < 1000 && !s.turn; i++) s = step(s, 16) as RubikState;
    const moving = handler("tick")(msg("tick", { dt: 16 }), s);
    expect(moving.filter((e: any) => e.plugin !== "store")).toHaveLength(2);
  });

  it("pause lets the move in flight land and holds the film; play goes on from there", () => {
    let s = filmState();
    const send = (name: string, payload?: unknown) => {
      s = { ...s, ...merged(handler(name)(msg(name, payload), s)) };
    };
    while (s.log.length < 2 || !s.turn) send("tick", { dt: 16 });
    expect(s.playLabel).toBe("Pause");
    send("play");
    expect(s.film.on).toBe(false);
    expect(s.playLabel).toBe("Play");
    for (let i = 0; i < 1000; i++) send("tick", { dt: 16 });
    expect(s.turn).toBeNull();
    expect(s.log).toEqual(GIF_MOVES.slice(0, 3));
    expect(read(s)).toBe(GIF_STATES[3]);
    send("play");
    expect(s.film.on).toBe(true);
    while (s.log.length < 4) send("tick", { dt: 16 });
    expect(read(s)).toBe(GIF_STATES[4]);
  });

  it("a move button takes the cube from the film; play then starts the film over", () => {
    let s = filmState();
    const send = (name: string, payload?: unknown) => {
      s = { ...s, ...merged(handler(name)(msg(name, payload), s)) };
    };
    while (s.log.length < 2) send("tick", { dt: 16 });
    send("turn", "R");
    expect(s.film).toEqual({ on: false, at: null, wait: 0 });
    for (let i = 0; i < 200; i++) send("tick", { dt: 16 });
    expect(s.log).toEqual([...GIF_MOVES.slice(0, 2), "R"]);
    const fx = handler("play")(msg("play"), s);
    expect(fx.filter((e: any) => e.plugin !== "store")).toHaveLength(2);
    s = { ...s, ...merged(fx) };
    expect(s.film).toEqual({ on: true, at: 0, wait: FILM_PAUSE_MS });
    expect(read(s)).toBe(GIF_STATES[0]);
    expect(s.log).toEqual([]);
  });

  it("the speed buttons change the pace of the film only", () => {
    let s = filmState();
    expect(s.speeds.filter((b) => b.isOn).map((b) => b.name)).toEqual(["1"]);
    s = { ...s, ...merged(handler("speed")(msg("speed", "2"), s)) };
    expect(s.speed).toBe(2);
    expect(s.speeds.filter((b) => b.isOn).map((b) => b.name)).toEqual(["2"]);
    expect(handler("speed")(msg("speed", "99"), s)).toEqual([]);
    let ms = 0;
    for (let i = 0; i < 10000 && !s.turn; i++) {
      s = step(s, 10) as RubikState;
      ms += 10;
    }
    expect(ms).toBe(FILM_PAUSE_MS / 2);
    for (ms = 0; s.turn; ms += 10) s = step(s, 10) as RubikState;
    expect(Math.abs(ms - FILM_TURN_MS / 2)).toBeLessThanOrEqual(10);
  });

  it("is drawn in the frame of the GIF, the cube where the GIF has it", () => {
    expect(FILM.width / FILM.height).toBeCloseTo(GIF.width / GIF.height, 9);
    const k = FILM.height / GIF.height;
    // the camera looks at the middle of the cube's canvas, which lies at the right of the frame
    expect(FILM.width - CUBE.width / 2).toBeCloseTo(GIF.cube.x * k, 0);
    expect(CUBE.height / 2).toBeCloseTo(GIF.cube.y * k, 0);
    const [d3, rings] = drawings(filmState()) as any[];
    expect(d3).toMatchObject({ target: "#cube", ...CUBE });
    expect(d3.scene.camera).toMatchObject({
      yaw: GIF.camera.yaw,
      pitch: GIF.camera.pitch,
      distance: GIF.camera.distance,
    });
    expect(d3.scene.camera.focal).toBeCloseTo(GIF.camera.focal * k, 9);
    // the diagram is in the middle of its own canvas, at the left of the frame
    expect(RINGS.width / 2).toBeCloseTo(GIF.rings.x * k, 0);
    expect(rings.ops[1]).toMatchObject({ op: "fillRect", w: RINGS.width });
    // the same size, so they stack as equals on a phone
    expect(RINGS).toEqual(CUBE);
  });
});

describe("rubik app", () => {
  it("draws the cube twice: 3D through canvas3d and the circles through canvas", () => {
    const [d3, rings, ...more] = drawings(initialState());
    expect(initialState().film.on).toBe(false);
    expect(initialState().isSolved).toBe(true);
    expect(rings).toMatchObject({
      plugin: "canvas",
      type: "draw",
      target: "#rings",
    });
    expect(d3).toMatchObject({
      plugin: "canvas3d",
      type: "render",
      target: "#cube",
    });
    expect(more).toEqual([]);
  });

  it("a move button queues the move; the clock plays it", () => {
    let s = initialState();
    s = { ...s, ...merged(handler("turn")(msg("turn", "R"), s)) };
    expect(s.queue).toEqual(["R"]);
    expect(s.isBusy).toBe(true);
    const mid = step(s, 100)!;
    expect(mid.turn?.name).toBe("R");
    expect(mid.log).toEqual([]);
    const done = step(mid, 1000)!;
    expect(done.turn).toBeNull();
    expect(done.log).toEqual(["R"]);
    expect(done.count).toBe(1);
    expect(done.isSolved).toBe(false);
    expect(step(done, 16)).toBeNull();
  });

  it("an unknown move is ignored", () => {
    expect(handler("turn")(msg("turn", "X"), initialState())).toEqual([]);
  });

  it("scramble then undo/replay ends unsolved, and the scramble can be played to the end", () => {
    let s = initialState();
    s = { ...s, ...merged(handler("scramble")(msg("scramble"), s)) };
    expect(s.queue).toHaveLength(20);
    for (let i = 0; i < 5000 && step(s, 16); i++) s = step(s, 16)!;
    expect(s.queue).toHaveLength(0);
    expect(s.log).toHaveLength(20);
    expect(s.isSolved).toBe(false);
    expect(isSolved(s.stickers)).toBe(false);
  });

  it("undo plays the inverse of the last move and drops it from the log", () => {
    let s = {
      ...initialState(),
      ...merged(handler("turn")(msg("turn", "U"), initialState())),
    };
    for (let i = 0; i < 100 && step(s, 50); i++) s = step(s, 50)!;
    expect(s.isSolved).toBe(false);
    s = { ...s, ...merged(handler("undo")(msg("undo"), s)) };
    expect(s.queue).toEqual(["U'"]);
    for (let i = 0; i < 100 && step(s, 50); i++) s = step(s, 50)!;
    expect(s.isSolved).toBe(true);
    expect(s.log).toEqual([]);
    expect(s.count).toBe(0);
  });

  it("undo again goes one move further back; a move after it is logged", () => {
    let s = initialState();
    const send = (name: string, payload?: unknown) => {
      s = { ...s, ...merged(handler(name)(msg(name, payload), s)) };
    };
    // through the tick handler, so what it writes to the store is covered too
    const play = () => {
      while (s.turn || s.queue.length) send("tick", { dt: 50 });
    };
    for (const m of ["R", "U", "F"]) send("turn", m);
    play();
    send("undo");
    play();
    expect(s.log).toEqual(["R", "U"]);
    send("undo");
    send("turn", "L"); // queued while the undo is still turning
    play();
    expect(s.log).toEqual(["R", "L"]);
    send("undo");
    play();
    send("undo");
    play();
    expect(s.log).toEqual([]);
    expect(s.isSolved).toBe(true);
    expect(handler("undo")(msg("undo"), s)).toEqual([]);
  });

  it("reset in the middle of an undo forgets the undo", () => {
    let s = initialState();
    const send = (name: string, payload?: unknown) => {
      s = { ...s, ...merged(handler(name)(msg(name, payload), s)) };
    };
    send("turn", "R");
    while (s.turn || s.queue.length) send("tick", { dt: 50 });
    send("undo");
    send("tick", { dt: 50 });
    send("reset");
    send("turn", "U");
    while (s.turn || s.queue.length) send("tick", { dt: 50 });
    expect(s.log).toEqual(["U"]);
  });

  it("the cube can be dragged while the film plays: the film goes on, seen from the new side", () => {
    const h = hand(filmState());
    while (!h.s.turn) h.send("tick", { dt: 16 });
    const before = h.s.camera;
    h.down(1, 100, 100);
    h.move(1, 160, 130);
    h.up(1, 160, 130);
    const turned = h.s.camera;
    expect(turned.yaw).not.toBe(before.yaw);
    expect(turned.pitch).toBeGreaterThan(before.pitch);
    expect(h.s.fingers).toEqual([]);
    h.move(1, 300, 300); // no button down: nothing
    expect(h.s.camera).toEqual(turned);
    while (h.s.log.length < 2) h.send("tick", { dt: 16 });
    expect(h.s.film.on).toBe(true);
    expect(h.s.camera).toEqual(turned);
  });
});

/** the app in hand, with fingers on the canvas of the cube */
function hand(start: RubikState, controls = "drag") {
  const h = {
    s: start,
    send(name: string, payload?: unknown) {
      h.s = { ...h.s, ...merged(handler(name)(msg(name, payload), h.s)) };
    },
    down: (pointer: number, x: number, y: number, primary = true) =>
      h.send("mouse", {
        type: "pointerdown",
        x,
        y,
        down: true,
        pointer,
        primary,
      }),
    move: (pointer: number, x: number, y: number) =>
      h.send("mouse", {
        type: "pointermove",
        x,
        y,
        down: h.s.fingers.some((f) => f.id === pointer),
        pointer,
      }),
    up: (pointer: number, x: number, y: number) =>
      h.send("mouse", { type: "pointerup", x, y, down: false, pointer }),
  };
  h.send("control", controls);
  return h;
}

describe("the three kinds of controls", () => {
  /** the middle of the cube's canvas is on the cube, its corner is beside it */
  const [cx, cy] = [CUBE.width / 2, CUBE.height / 2];
  const ON = [cx - 60, cy] as const; // the front face
  const BESIDE = [20, 20] as const;
  const view = (s: RubikState) => [s.camera.yaw, s.camera.pitch];

  it("the buttons choose them, and say what to do", () => {
    const h = hand(initialState());
    expect(h.s.controlModes.map((c) => c.name)).toEqual([
      "drag",
      "beside",
      "fingers",
    ]);
    const hints = h.s.controlModes.map((c) => {
      h.send("control", c.name);
      expect(h.s.controls).toBe(c.name);
      expect(h.s.controlModes.filter((b) => b.isOn)).toMatchObject([
        { name: c.name },
      ]);
      return h.s.hint;
    });
    expect(new Set(hints).size).toBe(3);
    expect(handler("control")(msg("control", "nope"), h.s)).toEqual([]);
  });

  it("reset brings the first view back too", () => {
    const h = hand(initialState(), "drag");
    const first = h.s.camera;
    h.down(1, ...ON);
    h.move(1, ON[0] + 80, ON[1]);
    expect(h.s.camera).not.toEqual(first);
    h.send("reset");
    expect(h.s.camera).toEqual(first);
  });

  it("drag: a drag on the cube turns the view and no layer", () => {
    const h = hand(initialState(), "drag");
    const before = view(h.s);
    h.down(1, ...ON);
    h.move(1, ON[0] + 80, ON[1]);
    expect(view(h.s)).not.toEqual(before);
    expect(h.s.queue).toEqual([]);
  });

  for (const controls of ["beside", "fingers"])
    it(`${controls}: a swipe on the cube turns one layer, once, and not the view`, () => {
      const h = hand(initialState(), controls);
      const before = view(h.s);
      h.down(1, ...ON);
      h.move(1, ON[0] + SWIPE / 2, ON[1]);
      expect(h.s.queue).toEqual([]); // too short yet
      h.move(1, ON[0] + SWIPE + 1, ON[1]);
      expect(h.s.queue).toHaveLength(1);
      h.move(1, ON[0] + 200, ON[1] + 50);
      expect(h.s.queue).toHaveLength(1);
      h.up(1, ON[0] + 200, ON[1] + 50);
      expect(view(h.s)).toEqual(before);
      while (h.s.turn || h.s.queue.length) h.send("tick", { dt: 16 });
      expect(h.s.log).toHaveLength(1);
      h.send("undo");
      while (h.s.turn || h.s.queue.length) h.send("tick", { dt: 16 });
      expect(h.s.isSolved).toBe(true);
    });

  it("beside: a drag beside the cube turns the view", () => {
    const h = hand(initialState(), "beside");
    const before = view(h.s);
    h.down(1, ...BESIDE);
    h.move(1, 120, 60);
    expect(view(h.s)).not.toEqual(before);
    expect(h.s.queue).toEqual([]);
  });

  it("fingers: two fingers turn the view by the way of their middle; one beside the cube does nothing", () => {
    const h = hand(initialState(), "fingers");
    const before = view(h.s);
    h.down(1, ...BESIDE);
    h.move(1, 120, 60);
    expect(view(h.s)).toEqual(before);
    h.up(1, 120, 60);
    h.down(1, ...ON);
    h.down(2, ON[0] + 100, ON[1], false);
    h.move(1, ON[0] + 80, ON[1]);
    h.move(2, ON[0] + 180, ON[1]);
    const one = hand(initialState(), "drag");
    one.down(1, ...ON);
    one.move(1, ON[0] + 80, ON[1]);
    expect(h.s.camera.yaw).toBeCloseTo(one.s.camera.yaw, 9);
    expect(h.s.queue).toEqual([]);
    // pinching does not jump: opposite ways cancel out
    const held = h.s.camera.yaw;
    h.move(1, ON[0] + 50, ON[1]);
    h.move(2, ON[0] + 210, ON[1]);
    expect(h.s.camera.yaw).toBeCloseTo(held, 9);
    h.up(1, 0, 0);
    h.up(2, 0, 0);
    expect(h.s.gesture).toEqual({ kind: "idle" });
  });

  it("a swipe takes the cube from the film, without waiting for its slow move", () => {
    const h = hand(filmState(), "fingers");
    while (!h.s.turn) h.send("tick", { dt: 16 });
    h.down(1, ...ON);
    h.move(1, ON[0] + 60, ON[1]);
    expect(h.s.film.on).toBe(false);
    let ms = 0;
    for (; h.s.turn || h.s.queue.length; ms += 16) h.send("tick", { dt: 16 });
    expect(h.s.log).toHaveLength(2);
    expect(ms).toBeLessThan(3 * TURN_MS);
  });
});
