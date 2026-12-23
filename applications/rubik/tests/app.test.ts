// The pure app: messages in, effects and state out. No DOM, no canvas.
import type { Message } from "@pavlus/client";
import { describe, expect, it } from "vitest";
import {
  CUBE,
  drawings,
  FRAME,
  initialState,
  RINGS,
  type RubikState,
  rubik,
  SWIPE,
  step,
  TURN_MS,
} from "../app/app.ts";
import { isSolved } from "../app/cube.ts";
import { GIF } from "../app/scene.ts";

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

describe("rubik app", () => {
  /** ticks until the cube rests; how long that took, ms */
  const play = (h: ReturnType<typeof hand>) => {
    let ms = 0;
    for (; h.s.turn || h.s.queue.length; ms += 10) h.send("tick", { dt: 10 });
    return ms;
  };
  const ask = (h: ReturnType<typeof hand>, ...moves: string[]) => {
    h.s = { ...h.s, queue: [...h.s.queue, ...moves] };
  };

  it("starts with the solved cube at rest: nothing plays, nothing is drawn again", () => {
    const s = initialState();
    expect(isSolved(s.stickers)).toBe(true);
    expect(step(s, 16)).toBeNull();
    expect(handler("tick")(msg("tick", { dt: 16 }), s)).toEqual([]);
  });

  it("draws the cube twice, in the frame of the GIF", () => {
    const [d3, rings, ...more] = drawings(initialState()) as any[];
    expect(more).toEqual([]);
    const k = FRAME.height / GIF.height;
    expect(FRAME.width / FRAME.height).toBeCloseTo(GIF.width / GIF.height, 9);
    // the camera looks at the middle of the cube's canvas, which lies at the right of the frame
    expect(FRAME.width - CUBE.width / 2).toBeCloseTo(GIF.cube.x * k, 0);
    expect(CUBE.height / 2).toBeCloseTo(GIF.cube.y * k, 0);
    expect(d3).toMatchObject({ plugin: "canvas3d", target: "#cube", ...CUBE });
    const { focal, ...camera } = GIF.camera;
    expect(d3.scene.camera).toMatchObject(camera);
    expect(d3.scene.camera.focal).toBeCloseTo(focal * k, 9);
    // the diagram is in the middle of its own canvas, at the left of the frame
    expect(RINGS.width / 2).toBeCloseTo(GIF.rings.x * k, 0);
    expect(rings).toMatchObject({ plugin: "canvas", target: "#rings" });
    expect(rings.ops[1]).toMatchObject({ op: "fillRect", w: RINGS.width });
    // the same size, so they stack as equals on a phone
    expect(RINGS).toEqual(CUBE);
  });

  it("a move takes its time, redrawing both pictures, and lands in the log", () => {
    const h = hand(initialState());
    ask(h, "R");
    const fx = handler("tick")(msg("tick", { dt: 16 }), h.s);
    expect(fx.filter((e: any) => e.plugin !== "store")).toHaveLength(2);
    expect(Math.abs(play(h) - TURN_MS)).toBeLessThanOrEqual(10);
    expect(h.s.log).toEqual(["R"]);
    expect(isSolved(h.s.stickers)).toBe(false);
  });

  it("the speed button goes through the speeds and back to the first", () => {
    const h = hand(initialState());
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(h.s.speedLabel);
      ask(h, "R");
      expect(Math.abs(play(h) - TURN_MS / h.s.speed)).toBeLessThanOrEqual(10);
      h.send("speed");
    }
    expect(seen).toEqual(["1×", "2×", "3×", "½×"]);
    expect(h.s.speedLabel).toBe("1×");
  });

  it("random mixes the cube; pressed again while it turns, it does nothing", () => {
    const h = hand(initialState());
    h.send("scramble");
    expect(h.s.queue).toHaveLength(20);
    h.send("tick", { dt: 10 });
    expect(handler("scramble")(msg("scramble"), h.s)).toEqual([]);
    play(h);
    expect(h.s.log).toHaveLength(20);
    expect(isSolved(h.s.stickers)).toBe(false);
    // and undo takes it all back
    for (let i = 0; i < 20; i++) {
      h.send("undo");
      play(h);
    }
    expect(isSolved(h.s.stickers)).toBe(true);
  });

  it("undo goes one move back at a time; a move after it is logged", () => {
    const h = hand(initialState());
    ask(h, "R", "U", "F");
    play(h);
    h.send("undo");
    expect(h.s.queue).toEqual(["F'"]);
    play(h);
    expect(h.s.log).toEqual(["R", "U"]);
    h.send("undo");
    ask(h, "L"); // queued while the undo is still turning
    play(h);
    expect(h.s.log).toEqual(["R", "L"]);
    for (let i = 0; i < 2; i++) {
      h.send("undo");
      play(h);
    }
    expect(h.s.log).toEqual([]);
    expect(isSolved(h.s.stickers)).toBe(true);
    expect(handler("undo")(msg("undo"), h.s)).toEqual([]);
  });

  it("reset in the middle of an undo forgets the undo", () => {
    const h = hand(initialState());
    ask(h, "R");
    play(h);
    h.send("undo");
    h.send("tick", { dt: 50 });
    h.send("reset");
    expect(isSolved(h.s.stickers)).toBe(true);
    ask(h, "U");
    play(h);
    expect(h.s.log).toEqual(["U"]);
  });

  it("the view can be turned while a layer turns", () => {
    const h = hand(initialState());
    ask(h, "R");
    h.send("tick", { dt: 50 });
    const before = h.s.camera;
    h.down(1, 100, 100);
    h.move(1, 160, 130);
    h.up(1, 160, 130);
    const turned = h.s.camera;
    expect(turned.yaw).not.toBe(before.yaw);
    expect(turned.pitch).toBeGreaterThan(before.pitch);
    h.move(1, 300, 300); // no button down: nothing
    play(h);
    expect(h.s.camera).toEqual(turned);
    expect(h.s.log).toEqual(["R"]);
  });
});

describe("the three kinds of controls", () => {
  /** the middle of the cube's canvas is on the cube, its corner is beside it */
  const [cx, cy] = [CUBE.width / 2, CUBE.height / 2];
  const ON = [cx - 60, cy] as const; // the front face
  const BESIDE = [20, 20] as const;
  const view = (s: RubikState) => [s.camera.yaw, s.camera.pitch];

  it("the buttons choose them, and say what they mean", () => {
    const h = hand(initialState());
    expect(h.s.controlModes.map((c) => c.name)).toEqual([
      "drag",
      "beside",
      "fingers",
    ]);
    expect(new Set(h.s.controlModes.map((c) => c.label)).size).toBe(3);
    for (const c of h.s.controlModes) {
      h.send("control", c.name);
      expect(h.s.controls).toBe(c.name);
      expect(h.s.controlModes.filter((b) => b.isOn)).toMatchObject([
        { name: c.name },
      ]);
    }
    expect(handler("control")(msg("control", "nope"), h.s)).toEqual([]);
    expect(initialState("fingers").controls).toBe("fingers");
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
      expect(isSolved(h.s.stickers)).toBe(true);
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
});
