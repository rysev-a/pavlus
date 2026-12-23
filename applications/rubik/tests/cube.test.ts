import { describe, expect, it } from "vitest";
import { sceneOps, project } from "@pavlus/client/plugins/canvas3d";
import { validateOps } from "@pavlus/client/plugins/canvas";
import {
  apply,
  applyAll,
  faceNow,
  FACES,
  inverse,
  isSolved,
  type Move,
  parseMove,
  scramble,
  solved,
} from "../app/cube.ts";
import {
  cameraOf,
  circlesOf,
  dotsOf,
  GIF,
  polysOf,
  placeAt,
  ringsOps,
  sceneOf,
  slotOf,
  swipeMove,
} from "../app/scene.ts";
import { GIF_DOTS, GIF_MOVES, GIF_STATES } from "./gif.fixture.ts";

const move = (name: string): Move => parseMove(name) as Move;

const key = (s: { p: readonly number[]; n: readonly number[] }) =>
  `${s.p}|${s.n}`;

describe("cube", () => {
  it("starts solved with 54 stickers, 9 on each face", () => {
    const c = solved();
    expect(c).toHaveLength(54);
    expect(isSolved(c)).toBe(true);
    for (const f of FACES)
      expect(c.filter((s) => faceNow(s) === f)).toHaveLength(9);
  });

  it("a move turns 8 stickers' places, four of them in a face cycle, and a move then its inverse is the identity", () => {
    for (const f of FACES) {
      const once = apply(solved(), f);
      expect(isSolved(once)).toBe(false);
      expect(once.filter((s, i) => key(s) !== key(solved()[i]))).toHaveLength(
        20,
      );
      expect(applyAll(once, [inverse(f)]).map(key)).toEqual(solved().map(key));
    }
  });

  it("four quarter turns come back; the sexy move has order 6", () => {
    expect(isSolved(applyAll(solved(), ["R", "R", "R", "R"]))).toBe(true);
    const sexy = ["R", "U", "R'", "U'"];
    expect(isSolved(applyAll(solved(), Array(6).fill(sexy).flat()))).toBe(true);
    expect(isSolved(applyAll(solved(), Array(5).fill(sexy).flat()))).toBe(
      false,
    );
  });

  it("R puts the front's right column on top, like a real cube", () => {
    const c = apply(solved(), "R");
    const onTopRight = c
      .filter((s) => s.p[0] === 1 && faceNow(s) === "U")
      .map((s) => s.c);
    expect(new Set(onTopRight)).toEqual(new Set(["F"]));
  });

  it("a middle slice turns 12 stickers and follows its face: M goes with L, E with D, S with F", () => {
    for (const [slice, face] of [
      ["M", "L"],
      ["E", "D"],
      ["S", "F"],
    ]) {
      const once = apply(solved(), slice);
      expect(once.filter((s, i) => key(s) !== key(solved()[i]))).toHaveLength(
        12,
      );
      expect(move(slice).axis).toBe(move(face).axis);
      expect(move(slice).turn).toBe(move(face).turn);
      expect(move(slice).layers).toEqual([0]);
      expect(applyAll(once, [inverse(slice)]).map(key)).toEqual(
        solved().map(key),
      );
    }
  });

  it("x, y, z turn the whole cube: it stays solved, with other faces in view", () => {
    for (const [whole, face] of [
      ["x", "R"],
      ["y", "U"],
      ["z", "F"],
    ]) {
      const once = apply(solved(), whole);
      expect(isSolved(once)).toBe(true);
      expect(once.map(key)).not.toEqual(solved().map(key));
      expect(move(whole).turn).toBe(move(face).turn);
      expect(isSolved(applyAll(solved(), [whole, `${whole}'`]))).toBe(true);
    }
    // y': what was on the left comes to the front, the front goes to the right
    const turned = apply(solved(), "y'");
    const seen = (f: string) =>
      new Set(turned.filter((s) => faceNow(s) === f).map((s) => s.c));
    expect(seen("F")).toEqual(new Set(["L"]));
    expect(seen("R")).toEqual(new Set(["F"]));
    expect(seen("U")).toEqual(new Set(["U"]));
  });

  it("goes through the 40 states of the GIF with its 39 moves", () => {
    /** the colours place by place, in the order of `solved()`, as the fixture writes them */
    const read = (stickers: ReturnType<typeof solved>) => {
      const at = new Map(stickers.map((s) => [key(s), s.c]));
      return solved()
        .map((s) => at.get(key(s)))
        .join("");
    };
    // the first 35 moves solve the cube, the last 4 turn it round
    let cube = applyAll(
      solved(),
      GIF_MOVES.slice(0, 35).reverse().map(inverse),
    );
    const seen = [read(cube)];
    for (const m of GIF_MOVES) {
      cube = apply(cube, m);
      seen.push(read(cube));
    }
    expect(seen).toEqual(GIF_STATES);
    expect(isSolved(cube)).toBe(true);
  });

  it("scrambles are deterministic and undoable", () => {
    const [a, next] = scramble(1);
    expect(scramble(1)[0]).toEqual(a);
    expect(next).not.toBe(1);
    const mixed = applyAll(solved(), a);
    expect(isSolved(mixed)).toBe(false);
    expect(isSolved(applyAll(mixed, [...a].reverse().map(inverse)))).toBe(true);
  });
});

describe("drawings", () => {
  it("the 3D scene shows three faces of the cube: 27 stickers", () => {
    const camera = { yaw: -0.6, pitch: 0.5, distance: 14, focal: 700 };
    const polys = polysOf(solved(), null);
    const seen = project({ camera, polys }, { width: 480, height: 400 }).filter(
      (p) => p.poly.tag,
    );
    expect(seen).toHaveLength(27);
    expect(
      validateOps(
        sceneOps(sceneOf(solved(), null, camera), { width: 480, height: 400 }),
      ),
    ).toBeNull();
  });

  it("mid-turn the moving layer is drawn rotated, and the open cube shows its far stickers from behind", () => {
    const camera = { yaw: -0.6, pitch: 0.5, distance: 14, focal: 700 };
    const size = { width: 480, height: 400 };
    const still = polysOf(solved(), null);
    expect(still).toHaveLength(54);
    expect(still.some((p) => p.twoSided)).toBe(false);
    const turning = polysOf(solved(), { move: move("U"), t: 0.5 });
    expect(turning).toHaveLength(54);
    expect(turning.map((p) => p.points)).not.toEqual(
      still.map((p) => p.points),
    );
    // only the layer that turns has moved
    expect(
      turning.filter((p, i) => String(p.points) !== String(still[i].points)),
    ).toHaveLength(21);
    // the cube is hollow: a turning face or slice opens it, and every sticker shows both sides
    expect(turning.every((p) => p.twoSided)).toBe(true);
    expect(project({ camera, polys: turning }, size)).toHaveLength(54);
    expect(
      polysOf(solved(), { move: move("M"), t: 0.5 }).every((p) => p.twoSided),
    ).toBe(true);
    // the whole cube turning stays closed
    expect(
      polysOf(solved(), { move: move("y"), t: 0.5 }).some((p) => p.twoSided),
    ).toBe(false);
    expect(
      validateOps(
        sceneOps(sceneOf(solved(), { move: move("U"), t: 0.5 }, camera), size),
      ),
    ).toBeNull();
  });

  it("the camera of the GIF shows the top, the front on the left and the right face", () => {
    const size = { width: 578, height: 535 };
    const seen = project(
      { camera: cameraOf(size), polys: polysOf(solved(), null) },
      size,
    );
    expect(new Set(seen.map((p) => p.poly.tag?.split("|")[1]))).toEqual(
      new Set(["U", "F", "R"]),
    );
    const xOf = (f: string) => {
      const pts = seen
        .filter((p) => p.poly.tag?.endsWith(`|${f}`))
        .flatMap((p) => p.screen);
      return pts.reduce((a, q) => a + q[0], 0) / pts.length;
    };
    expect(xOf("F")).toBeLessThan(xOf("R"));
  });
});

describe("swipes on the cube", () => {
  const size = { width: 578, height: 535 };
  const camera = cameraOf(size);
  const front = (x: number, y: number) =>
    ({ p: [x, y, 1], n: [0, 0, 1] }) as const;

  it("turns the layer under the finger the way the finger goes", () => {
    const swipe = (x: number, y: number, dx: number, dy: number) =>
      swipeMove(camera, size, front(x, y), dx, dy);
    expect(swipe(1, 1, 50, 5)).toBe("U'");
    expect(swipe(1, 1, -50, -5)).toBe("U");
    expect(swipe(0, 0, 50, 5)).toBe("E");
    expect(swipe(0, -1, 50, 5)).toBe("D");
    expect(swipe(1, 0, 0, -50)).toBe("R");
    expect(swipe(1, 0, 0, 50)).toBe("R'");
    expect(swipe(0, 0, 0, 50)).toBe("M");
    expect(swipe(-1, 0, 0, 50)).toBe("L");
  });

  it("from any side of the cube, the sticker follows the finger", () => {
    for (const cam of [
      camera,
      { ...camera, yaw: 2.2, pitch: -0.6 },
      { ...camera, yaw: -2.5, pitch: 0.9 },
    ]) {
      const seen = project(
        { camera: cam, polys: polysOf(solved(), null) },
        size,
      );
      expect(seen.length).toBeGreaterThan(8);
      for (const { index, screen } of seen) {
        const mid = (q: [number, number][]) => [
          q.reduce((a, b) => a + b[0], 0) / 4,
          q.reduce((a, b) => a + b[1], 0) / 4,
        ];
        const [x, y] = mid(screen);
        const place = placeAt(cam, size, x, y);
        expect(place).toEqual({ p: solved()[index].p, n: solved()[index].n });
        if (!place) continue;
        for (let deg = 5; deg < 360; deg += 30) {
          const [dx, dy] = [Math.cos(deg), Math.sin(deg)].map((v) => v * 40);
          const m = move(swipeMove(cam, size, place, dx, dy));
          expect(m.layers).toEqual([place.p[m.axis]]);
          const back = move(swipeMove(cam, size, place, -dx, -dy));
          expect(back).toEqual({ ...m, turn: -m.turn });
        }
      }
    }
  });

  it("beside the cube there is no place", () => {
    expect(placeAt(camera, size, 10, 10)).toBeNull();
  });
});

describe("the diagram of circles", () => {
  const size = { width: 1065, height: 535 };
  const circles = circlesOf(size);

  it("has the proportions of the GIF: families 2.5 steps from the middle, radii 3.5, 4.5, 5.5", () => {
    const k = size.height / GIF.height;
    const u = GIF.unit * k;
    for (const family of circles) {
      expect(
        Math.hypot(
          family[0].x - GIF.rings.x * k,
          family[0].y - GIF.rings.y * k,
        ) / u,
      ).toBeCloseTo(2.5, 9);
      expect(family.map((c) => c.r / u)).toEqual([5.5, 4.5, 3.5]);
      expect(new Set(family.map((c) => `${c.x},${c.y}`)).size).toBe(1);
    }
    // y on top, z at the bottom left, x at the bottom right
    const [x, y, z] = circles.map((f) => f[0]);
    expect(y.y).toBeLessThan(x.y);
    expect(z.x).toBeLessThan(y.x);
    expect(y.x).toBeLessThan(x.x);
    expect(z.y).toBeCloseTo(x.y, 9);
  });

  it("puts every dot where the GIF has it, to under half a pixel of the GIF", () => {
    const gif = circlesOf({ width: GIF.width, height: GIF.height });
    const off = solved().map((s, i) => {
      const q = slotOf(gif, s.p, s.n);
      return Math.hypot(q.x - GIF_DOTS[i][0], q.y - GIF_DOTS[i][1]);
    });
    expect(Math.max(...off)).toBeLessThan(0.5);
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(0.25);
  });

  it("gives all 54 stickers their own place, at the crossing of two circles", () => {
    const all = solved();
    const places = all.map((s) => slotOf(circles, s.p, s.n));
    expect(
      new Set(places.map((q) => `${Math.round(q.x)},${Math.round(q.y)}`)).size,
    ).toBe(54);
    for (const [q, s] of places.map((q, i) => [q, all[i]] as const)) {
      const on = circles.flatMap((f, a) =>
        f.filter(
          (c, l) =>
            Math.abs(Math.hypot(q.x - c.x, q.y - c.y) - c.r) < 1e-6 &&
            s.p[a] === l - 1,
        ),
      );
      expect(on).toHaveLength(2);
    }
  });

  it("the geometry is fixed: a turn only moves the colours between places", () => {
    const after = applyAll(solved(), ["R", "U'"]);
    const places = (st: typeof after) =>
      new Set(st.map((s) => JSON.stringify(slotOf(circles, s.p, s.n))));
    expect(places(after)).toEqual(places(solved()));
  });

  const NAMES = [..."UDFBRLMESxyz"].flatMap((f) => [f, `${f}'`]);
  const dotKey = (d: { x: number; y: number; c: string }) =>
    `${Math.round(d.x)},${Math.round(d.y)},${d.c}`;

  it("every move lands its dots on the next state", () => {
    for (const name of NAMES) {
      const end = dotsOf(solved(), { move: move(name), t: 1 }, circles);
      const next = dotsOf(applyAll(solved(), [name]), null, circles);
      expect(new Set(end.map(dotKey)), name).toEqual(new Set(next.map(dotKey)));
      expect(
        validateOps(ringsOps(solved(), { move: move(name), t: 0.5 }, size)),
      ).toBeNull();
    }
  });

  it("the dots of a ring stay on their circle all the way, and all go the same way round", () => {
    for (const name of NAMES) {
      const m = move(name);
      const o = circles[m.axis][1];
      const angle = (d: { x: number; y: number }) =>
        Math.atan2(d.y - o.y, d.x - o.x);
      const ring = solved()
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => m.layers.includes(s.p[m.axis]) && s.n[m.axis] === 0);
      expect(ring).toHaveLength(12 * m.layers.length);
      const steps = 40;
      const frames = Array.from({ length: steps + 1 }, (_, k) =>
        dotsOf(solved(), { move: m, t: k / steps }, circles),
      );
      const swept = ring.map(({ s, i }) => {
        const r = circles[m.axis][s.p[m.axis] + 1].r;
        let sum = 0;
        for (let k = 0; k <= steps; k++) {
          const d = frames[k][i];
          expect(Math.hypot(d.x - o.x, d.y - o.y)).toBeCloseTo(r, 6);
          if (k) {
            const da = angle(d) - angle(frames[k - 1][i]);
            sum += da - 2 * Math.PI * Math.round(da / (2 * Math.PI));
          }
        }
        return sum;
      });
      // same way round for all twelve…
      expect(new Set(swept.map(Math.sign)).size, name).toBe(1);
      // …and the four hops of a dot's cycle make exactly one turn: three short
      // hops between neighbouring faces and a long one round the far side
      const hops = swept.map(Math.abs);
      expect(hops.reduce((a, b) => a + b, 0) / (2 * Math.PI)).toBeCloseTo(
        3 * m.layers.length,
        6,
      );
      expect(Math.max(...hops)).toBeGreaterThan(2.4 * Math.min(...hops));
      expect(Math.max(...hops)).toBeGreaterThan(Math.PI * 0.85);
    }
  });

  it("the nine dots of a turning face swing round the centre of the family; the middle one of the near face stays", () => {
    const m = move("U");
    const o = circles[1][1];
    const still = dotsOf(solved(), null, circles);
    const mid = dotsOf(solved(), { move: m, t: 0.5 }, circles);
    const end = dotsOf(solved(), { move: m, t: 1 }, circles);
    solved().forEach((s, i) => {
      if (s.c !== "U") return;
      const r = (d: { x: number; y: number }) =>
        Math.hypot(d.x - o.x, d.y - o.y);
      // half-way, a dot is half-way in distance from the centre
      expect(r(mid[i])).toBeCloseTo((r(still[i]) + r(end[i])) / 2, 6);
      if (s.p[0] === 0 && s.p[2] === 0) {
        expect(mid[i].x).toBeCloseTo(still[i].x, 6);
        expect(mid[i].y).toBeCloseTo(still[i].y, 6);
      } else expect(dotKey(mid[i])).not.toBe(dotKey(still[i]));
    });
    expect(mid.filter((d) => d.moving)).toHaveLength(21);
  });
});
