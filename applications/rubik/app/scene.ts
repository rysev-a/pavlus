// The cube as drawings: a 3D scene for the canvas3d plugin and the diagram of
// circles as plain canvas ops. Pure functions of the stickers.
//
// The diagram and the 3D cube are drawn the way the reference GIF draws them
// (see the README): `GIF` holds what was measured in it, and every proportion
// below comes from those numbers.
import type { CanvasOp } from "@pavlus/client/plugins/canvas";
import {
  type Camera3,
  type Poly3,
  pick,
  project,
  type Scene3,
  type Vec3,
} from "@pavlus/client/plugins/canvas3d";
import {
  AXES,
  type Axis,
  angleOf,
  COLOR,
  type Face,
  faceNow,
  inLayer,
  layerMove,
  type Move,
  rotate,
  type Sticker,
  solved,
  type Vec,
} from "./cube.ts";

/**
 * The reference animation, measured: a 426 × 214 frame, the diagram of circles
 * on the left and the cube on the right. Lengths are in GIF px; a drawing
 * `height` px tall scales them by `height / GIF.height`.
 */
export const GIF = {
  width: 426,
  height: 214,
  /** the middle of the diagram: the centre of the triangle of the three families */
  rings: { x: 115.64, y: 107 },
  /** the step between two circles of a family. In units: the families are 2.5 from the middle, the radii are 3.5, 4.5, 5.5 */
  unit: 12.2,
  /** the radius of a dot */
  dot: 4.6,
  /** the point of the frame the camera looks at */
  cube: { x: 310.48, y: 107.09 },
  /** the camera of the cube, a cubie being 1 wide; `focal` in GIF px */
  camera: { yaw: -0.688, pitch: 0.507, distance: 9.22, focal: 281.76 },
} as const;

type Size = { width: number; height: number };
/** a move in flight and how far it has got (0..1) */
export type Turn = { move: Move; t: number };

/** slow in, slow out: a move starts and lands softly */
export const ease = (t: number): number => t * t * (3 - 2 * t);

/** the GIF's camera for a drawing `size.height` px tall */
export const cameraOf = (size: Size): Camera3 => ({
  ...GIF.camera,
  focal: (GIF.camera.focal * size.height) / GIF.height,
});

const EDGE = "#222222"; // the thin lines between the stickers
const RING = "#8a8a8a"; // the circles of the diagram
const PAPER = "#ffffff";

const add = (a: Vec, b: Vec): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** two unit vectors that span the plane of a face */
function tangents(n: Vec): [Vec, Vec] {
  if (n[1] !== 0)
    return [
      [1, 0, 0],
      [0, 0, n[1]],
    ];
  if (n[0] !== 0)
    return [
      [0, 1, 0],
      [0, 0, n[0] * -1],
    ];
  return [
    [1, 0, 0],
    [0, n[2], 0],
  ];
}

/** the side `n` of the cubie at `p`: a whole square, counter-clockwise from outside */
function square(p: Vec, n: Vec): Vec3[] {
  const [u, v] = tangents(n);
  const c = add(p, mul(n, 0.5));
  const corner = (a: number, b: number) =>
    add(c, add(mul(u, a * 0.5), mul(v, b * 0.5)));
  const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  // `tangents` is not always right-handed with n: flip when its normal points inwards
  return dot(cross(add(q[1], mul(q[0], -1)), add(q[2], mul(q[0], -1))), n) > 0
    ? q
    : q.reverse();
}

/**
 * The cube as polygons: the 54 stickers, each a whole side of its cubie with a
 * thin dark edge — and nothing else. As in the GIF the cube is hollow: while a
 * layer turns you look in through the gap and see the stickers of the far
 * sides from behind, in their own colours. So while the cube is open the
 * stickers are drawn from both sides.
 */
export function polysOf(
  stickers: Sticker[],
  turn: Turn | null,
  line = 1.5,
): Poly3[] {
  // the whole cube turning stays closed; a face or a slice opens it
  const open = turn !== null && turn.move.layers.length < 3;
  return stickers.map((s) => {
    const place = (pts: Vec3[]): Vec3[] =>
      turn && inLayer(s, turn.move)
        ? pts.map((q) =>
            rotate(q, AXES[turn.move.axis], angleOf(turn.move, turn.t)),
          )
        : pts;
    return {
      points: place(square(s.p, s.n)),
      normal: place([s.n as Vec3])[0],
      fill: COLOR[s.c],
      stroke: EDGE,
      lineWidth: line,
      twoSided: open,
      tag: `${s.p.join(",")}|${faceNow(s)}`,
    };
  });
}

/** The scene of the cube. No background: the page shows through, as the white of the GIF. */
export const sceneOf = (
  stickers: Sticker[],
  turn: Turn | null,
  camera: Camera3,
  line = 1.5,
): Scene3 => ({ camera, polys: polysOf(stickers, turn, line) });

// ------------------------------------------------------------ swipes on the cube

/** a place on the surface of the cube: the cubie and the side of it */
export interface Place {
  p: Vec;
  n: Vec;
}

const PLACES = solved();
const CLOSED = polysOf(PLACES, null);

/**
 * The place of the cube under a point of its canvas, or null beside the cube.
 * Places do not move with the stickers, so a layer in flight does not matter.
 */
export function placeAt(
  camera: Camera3,
  size: Size,
  x: number,
  y: number,
): Place | null {
  const hit = pick({ camera, polys: CLOSED }, size, x, y);
  return hit && { p: PLACES[hit.index].p, n: PLACES[hit.index].n };
}

/**
 * The move a swipe asks for: of the two layers through the place, each turning
 * either way, the one that carries the sticker the way the finger went on the
 * screen.
 */
export function swipeMove(
  camera: Camera3,
  size: Size,
  place: Place,
  dx: number,
  dy: number,
): string {
  const from = add(place.p, mul(place.n, 0.5));
  let best = { cos: -2, name: "" };
  for (const axis of [0, 1, 2] as Axis[]) {
    if (place.n[axis] !== 0) continue; // it would only spin the face under the finger
    for (const turn of [1, -1] as const) {
      const along = cross(mul(AXES[axis], turn), place.n);
      const [line] = project(
        {
          camera,
          polys: [
            {
              points: [from, add(from, mul(along, 0.5)), from],
              twoSided: true,
            },
          ],
        },
        size,
      );
      const [a, b] = line.screen;
      const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
      const cos =
        (ux * dx + uy * dy) / (Math.hypot(ux, uy) * Math.hypot(dx, dy) || 1);
      if (cos > best.cos)
        best = { cos, name: layerMove(axis, place.p[axis], turn) };
    }
  }
  return best.name;
}

// ------------------------------------------------------------ the rings diagram
//
// The flat diagram of many circles. Three families of three nested circles, one
// family per axis of the cube, one circle per layer: a circle is the ring of 12
// stickers that a turn of that layer carries around. Every sticker lies on
// exactly two rings (the two axes of its face), so its dot sits where two
// circles of different families cross: 3 pairs of families × 9 pairs of circles
// × 2 crossings = 54 places. The circles never move; the cube's state is mapped
// onto the places, and a turn carries the dots from place to place.
//
// The proportions are the GIF's, to a quarter of a pixel of its 54 dots: with
// the step between two circles as the unit, the three families sit 2.5 units
// from the middle of the diagram and their circles have radii 3.5, 4.5 and 5.5.

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** where the family of each axis sits, degrees: x at the bottom right, y on top, z at the bottom left */
const FAMILY_AT = [330, 90, 210];

/** the nine circles, `[axis][layer + 1]`: the +1 layer has the smallest circle */
export function circlesOf(size: Size): Circle[][] {
  const k = size.height / GIF.height;
  const u = GIF.unit * k;
  return FAMILY_AT.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const x = GIF.rings.x * k + 2.5 * u * Math.cos(a);
    const y = GIF.rings.y * k - 2.5 * u * Math.sin(a);
    return [5.5, 4.5, 3.5].map((r) => ({ x, y, r: r * u }));
  });
}

export type Pt = { x: number; y: number };

/** Where two circles cross, with the steps of the calculation (the help page shows them). */
export interface Crossing {
  /** the distance between the centres */
  d: number;
  /** from the centre of `a` to the foot of the perpendicular, and the foot */
  l: number;
  foot: Pt;
  /** from the foot to either crossing */
  h: number;
  points: [Pt, Pt];
}

export function crossingOf(a: Circle, b: Circle): Crossing {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const l = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a.r * a.r - l * l));
  const foot = { x: a.x + (l * dx) / d, y: a.y + (l * dy) / d };
  const [ox, oy] = [(h * dy) / d, (h * dx) / d];
  return {
    d,
    l,
    foot,
    h,
    points: [
      { x: foot.x + ox, y: foot.y - oy },
      { x: foot.x - ox, y: foot.y + oy },
    ],
  };
}

const axisOf = (v: Vec): number => (v[0] !== 0 ? 0 : v[1] !== 0 ? 1 : 2);

/** where the sticker at cubie `p` facing `n` has its dot */
export function slotOf(circles: Circle[][], p: Vec, n: Vec): Pt {
  const c = axisOf(n);
  const [a, b] = [0, 1, 2].filter((i) => i !== c);
  const [u, v] = crossingOf(circles[a][p[a] + 1], circles[b][p[b] + 1]).points;
  // the two crossings are the two faces on axis c: the + face is the one around c's own centre
  const centre = circles[c][1];
  const far = (q: Pt) => Math.hypot(q.x - centre.x, q.y - centre.y);
  const [inner, outer] = far(u) <= far(v) ? [u, v] : [v, u];
  return n[c] > 0 ? inner : outer;
}

const TURN = Math.PI * 2;
const mod = (a: number, m: number): number => ((a % m) + m) % m;
/** the same angle, between -π and π */
const wrap = (a: number): number => a - TURN * Math.round(a / TURN);

/** where a place goes when the whole move is done */
const turned = (v: Vec, m: Move): Vec =>
  rotate(v, AXES[m.axis], angleOf(m, 1)).map(Math.round) as unknown as Vec;

/** Which way a move carries its dots round its family on the screen: 1 = with the growing angle. */
function windOf(circles: Circle[][], m: Move): 1 | -1 {
  const o = circles[m.axis][1];
  const at = (p: Vec, n: Vec): number => {
    const q = slotOf(circles, p, n);
    return Math.atan2(q.y - o.y, q.x - o.x);
  };
  // a place on a ring of the move and the three it goes through: taken the
  // right way round, the four hops add up to one turn; the wrong way, to three
  const side = AXES[(m.axis + 1) % 3];
  let p: Vec = add(side, mul(AXES[m.axis], m.layers[0]));
  let n: Vec = side;
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const [p2, n2] = [turned(p, m), turned(n, m)];
    sum += mod(at(p2, n2) - at(p, n), TURN);
    [p, n] = [p2, n2];
  }
  return sum < 1.5 * TURN ? 1 : -1;
}

export interface Dot {
  x: number;
  y: number;
  c: Face;
  /** carried by the move in flight */
  moving: boolean;
}

/** The way of one dot during a move, in polar coordinates about the centre of the family. */
export interface Path {
  /** the centre the dot goes round */
  o: Pt;
  /** angle and distance at the start (the y axis goes down, so angles grow clockwise) */
  a0: number;
  r0: number;
  /** how far the angle goes, with its sign */
  da: number;
  /** the distance at the end */
  r1: number;
}

/**
 * The way a move takes the dot of a sticker, the way the GIF does: about the
 * centre of the family, both the angle and the distance going evenly from the
 * old place to the new one. So a dot of the ring keeps its distance and slides
 * along its circle — the long way round when its next place is on the far side
 * — and the nine dots of a turning face swing round to each other's places.
 * (Checked against all 181 in-between frames of the GIF.)
 */
export function pathOf(
  circles: Circle[][],
  m: Move,
  s: { p: Vec; n: Vec },
  wind = windOf(circles, m),
): Path {
  const { x, y } = circles[m.axis][1];
  const here = slotOf(circles, s.p, s.n);
  const there = slotOf(circles, turned(s.p, m), turned(s.n, m));
  const a0 = Math.atan2(here.y - y, here.x - x);
  let da = Math.atan2(there.y - y, there.x - x) - a0;
  if (s.n[m.axis] < 0) {
    // the face on the far side of the family does not go round its centre: the short way
    da = wrap(da);
  } else {
    // every other dot goes round the centre with the turn (the middle of the near face stays)
    da = mod(wind * da, TURN);
    da = da > TURN - 1e-9 ? 0 : wind * da;
  }
  return {
    o: { x, y },
    a0,
    r0: Math.hypot(here.x - x, here.y - y),
    da,
    r1: Math.hypot(there.x - x, there.y - y),
  };
}

/** where the dot is at `t` of its way (0..1) */
export function along(path: Path, t: number): Pt {
  const a = path.a0 + path.da * t;
  const r = path.r0 + (path.r1 - path.r0) * t;
  return { x: path.o.x + r * Math.cos(a), y: path.o.y + r * Math.sin(a) };
}

/** Every dot where the state and the move in flight put it. */
export function dotsOf(
  stickers: Sticker[],
  turn: Turn | null,
  circles: Circle[][],
): Dot[] {
  const wind = turn ? windOf(circles, turn.move) : 1;
  return stickers.map((s) =>
    turn && inLayer(s, turn.move)
      ? {
          ...along(pathOf(circles, turn.move, s, wind), turn.t),
          c: s.c,
          moving: true,
        }
      : { ...slotOf(circles, s.p, s.n), c: s.c, moving: false },
  );
}

/** The diagram of circles on white: the nine rings and the 54 dots. */
export function ringsOps(
  stickers: Sticker[],
  turn: Turn | null,
  size: Size,
): CanvasOp[] {
  const k = size.height / GIF.height;
  const circles = circlesOf(size);
  const ops: CanvasOp[] = [
    { op: "fillStyle", value: PAPER },
    { op: "fillRect", x: 0, y: 0, w: size.width, h: size.height },
    { op: "strokeStyle", value: RING },
    { op: "lineWidth", value: 0.6 * k },
  ];
  for (const ring of circles.flat())
    ops.push(
      { op: "beginPath" },
      { op: "arc", x: ring.x, y: ring.y, r: ring.r, start: 0, end: TURN },
      { op: "stroke" },
    );
  ops.push(
    { op: "lineWidth", value: 0.5 * k },
    { op: "strokeStyle", value: EDGE },
  );
  const dots = dotsOf(stickers, turn, circles);
  // the dots on the move go on top of the ones they pass
  for (const d of [
    ...dots.filter((d) => !d.moving),
    ...dots.filter((d) => d.moving),
  ])
    ops.push(
      { op: "fillStyle", value: COLOR[d.c] },
      { op: "beginPath" },
      { op: "arc", x: d.x, y: d.y, r: GIF.dot * k, start: 0, end: TURN },
      { op: "fill" },
      { op: "stroke" },
    );
  return ops;
}
