// The help page, step by step (in Russian): how the diagram of circles is built
// and how it moves. Every step is a pure function of its progress `p` (0..1):
// the picture and the numbers next to it. The geometry and the motion are not
// retold here, they are the functions of scene.ts the cube itself is drawn with.
import type { CanvasOp } from "@pavlus/client/plugins/canvas";
import { sceneOps } from "@pavlus/client/plugins/canvas3d";
import {
  AXES,
  type Axis,
  angleOf,
  COLOR,
  type Face,
  faceNow,
  inLayer,
  type Move,
  parseMove,
  rotate,
  type Sticker,
  solved,
} from "../cube.ts";
import {
  along,
  type Circle,
  cameraOf,
  circlesOf,
  crossingOf,
  dotsOf,
  ease,
  GIF,
  type Path,
  type Pt,
  pathOf,
  polysOf,
  slotOf,
  type Turn,
} from "../scene.ts";

/** the canvas of the page: the diagram at the left, a small cube in the top right corner */
export const STAGE = { width: 620, height: 500 };
const K = 2.5; // px of the canvas in a px of the GIF
const U = GIF.unit * K; // the step between two circles
const SHIFT = -35;
export const CIRCLES: Circle[][] = circlesOf({
  width: STAGE.width,
  height: GIF.height * K,
}).map((family) => family.map((c) => ({ ...c, x: c.x + SHIFT })));
const G: Pt = { x: GIF.rings.x * K + SHIFT, y: GIF.rings.y * K };
const FULL = Math.PI * 2;

/** what the person chose */
export interface Choice {
  /** the circles of step 3: index in the families y and z */
  ringA: number;
  ringB: number;
  /** the move of the steps about motion */
  move: string;
  /** the dot they follow: index in the stickers */
  dot: number;
  /** which dots the steps with the switch show */
  view: View;
  stickers: Sticker[];
}

/** all the dots, the ones that move, or only the ones of the turning face */
export type View = "all" | "moving" | "face";
export const VIEWS: { name: View; label: string }[] = [
  { name: "all", label: "Все точки" },
  { name: "moving", label: "Только едут" },
  { name: "face", label: "Только грань" },
];

export interface Picture {
  ops: CanvasOp[];
  /** the calculation, line by line */
  lines: string[];
}

export interface Step {
  title: string;
  text: string;
  /** how long it plays, ms */
  ms: number;
  /** plays again and again */
  loop?: boolean;
  /** what can be chosen on it */
  pick?: "circles" | "move" | "dot" | "face";
  /** has the switch of the dots, and starts with this */
  view?: View;
  draw(p: number, c: Choice): Picture;
}

// ------------------------------------------------------------------ the pencils

const INK = "#222222";
const FAINT = "#c9c9d1";
const HOT = "#e8590c";
/** the families of the axes x, y, z */
const AXIS = ["#0b7285", "#d9480f", "#7048e8"];
const AXIS_NAME = ["x", "y", "z"];

const path = (points: Pt[], color: string, width: number): CanvasOp[] => [
  { op: "strokeStyle", value: color },
  { op: "lineWidth", value: width },
  { op: "beginPath" },
  ...points.map(
    ({ x, y }, i): CanvasOp => ({ op: i ? "lineTo" : "moveTo", x, y }),
  ),
  { op: "stroke" },
];
const arc = (
  o: Pt,
  r: number,
  start: number,
  end: number,
  color: string,
  width: number,
): CanvasOp[] => [
  { op: "strokeStyle", value: color },
  { op: "lineWidth", value: width },
  { op: "beginPath" },
  { op: "arc", x: o.x, y: o.y, r, start, end, ccw: end < start },
  { op: "stroke" },
];
const ring = (c: Circle, color: string, width: number): CanvasOp[] =>
  arc(c, c.r, 0, FULL, color, width);
const disc = (q: Pt, r: number, fill: string, edge = INK): CanvasOp[] => [
  { op: "fillStyle", value: fill },
  { op: "beginPath" },
  { op: "arc", x: q.x, y: q.y, r, start: 0, end: FULL },
  { op: "fill" },
  ...arc(q, r, 0, FULL, edge, 1.2),
];
const label = (
  text: string,
  x: number,
  y: number,
  color = INK,
  size = 20,
): CanvasOp[] => [
  { op: "font", value: `600 ${size}px system-ui, sans-serif` },
  { op: "textAlign", value: "center" },
  { op: "textBaseline", value: "middle" },
  // white under the letters, so that a line behind them does not cut them
  { op: "strokeStyle", value: "#ffffff" },
  { op: "lineWidth", value: 5 },
  { op: "strokeText", text, x, y },
  { op: "fillStyle", value: color },
  { op: "fillText", text, x, y },
];
const dashed = (ops: CanvasOp[]): CanvasOp[] => [
  { op: "setLineDash", segments: [7, 6] },
  ...ops,
  { op: "setLineDash", segments: [] },
];
/** a colour mixed with white: `k` of it is left (not see-through, so no lines show in a pale dot) */
const pale = (hex: string, k: number): string =>
  `#${[1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
    .map((v) => Math.round(255 - (255 - v) * k))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
const paleDisc = (q: Pt, r: number, fill: string, k: number): CanvasOp[] =>
  disc(q, r, pale(fill, k), pale(INK, Math.max(k, 0.25)));
const rings = (color = FAINT, width = 1.5): CanvasOp[] =>
  CIRCLES.flat().flatMap((c) => ring(c, color, width));
const DOT = GIF.dot * K;

/** the small cube in the corner: the lit stickers in their colours, the others pale */
function cube(
  stickers: Sticker[],
  turn: Turn | null = null,
  lit: (s: Sticker) => boolean = () => true,
  behind = false,
): CanvasOp[] {
  const size = { width: 190, height: 190 };
  const front = cameraOf(size);
  const camera = behind
    ? { ...front, yaw: front.yaw + Math.PI, pitch: -front.pitch }
    : front;
  const polys = polysOf(stickers, turn, 1).map((poly, i) =>
    lit(stickers[i]) ? poly : { ...poly, fill: "#ececf1", stroke: "#9a9aa5" },
  );
  return [
    { op: "save" },
    { op: "translate", x: STAGE.width - 180, y: -16 },
    ...sceneOps({ camera, polys }, size),
    { op: "restore" },
    ...(behind ? label("вид сзади", STAGE.width - 85, 170, "#777783", 15) : []),
  ];
}

// ------------------------------------------------------------------ the numbers

const num = (v: number, digits = 2): string =>
  v
    .toFixed(digits)
    .replace(/^-(?=0[.]?0*$)/, "")
    .replace("-", "−")
    .replace(".", ",");
const inU = (px: number, unit = U): string => `${num(px / unit)}u`;
const deg = (a: number): string => `${num((a * 180) / Math.PI, 0)}°`;
/** the part of `p` that belongs to phase `i` of `n`, 0..1 */
const phase = (p: number, i: number, n: number): number =>
  Math.max(0, Math.min(1, p * n - i));
const mix = (a: Pt, b: Pt, t: number): Pt => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

// ------------------------------------------------------------------ the choices

export const MOVES = [
  { name: "U", label: "U верх" },
  { name: "R", label: "R право" },
  { name: "F", label: "F перед" },
  { name: "D", label: "D низ" },
  { name: "M", label: "M середина" },
  { name: "y", label: "y весь куб" },
];

const moveOf = (c: Choice): Move => parseMove(c.move) as Move;

/** the dot with the longest way: the most telling one to follow */
export function longest(stickers: Sticker[], name: string): number {
  const m = parseMove(name) as Move;
  let best = { i: 0, way: -1 };
  stickers.forEach((s, i) => {
    const way = inLayer(s, m) ? Math.abs(pathOf(CIRCLES, m, s).da) : -1;
    if (way > best.way + 1e-9) best = { i, way };
  });
  return best.i;
}

/** a sticker of a face that turns: its dot is not on the circle of the move */
const onFace = (s: Sticker, m: Move): boolean =>
  inLayer(s, m) && s.n[m.axis] !== 0;
export const hasFace = (name: string): boolean =>
  solved().some((s) => onFace(s, parseMove(name) as Move));

/** the dot of the face whose distance from the centre changes most */
export function slantest(stickers: Sticker[], name: string): number {
  const m = parseMove(name) as Move;
  let best = { i: 0, by: -1 };
  stickers.forEach((s, i) => {
    if (!onFace(s, m)) return;
    const { r0, r1 } = pathOf(CIRCLES, m, s);
    const by = Math.abs(r1 - r0);
    if (by > best.by + 1e-9) best = { i, by };
  });
  return best.i;
}

/** the circles as a picture shows them, and the length of `u` in it */
interface Scale {
  circles: Circle[][];
  unit: number;
}
const WHOLE: Scale = { circles: CIRCLES, unit: U };

/** the turning face and the centre it goes round, as big as fits beside the small cube */
function closeUp(c: Choice): Scale {
  const m = moveOf(c);
  const points = c.stickers
    .filter((s) => onFace(s, m))
    .flatMap((s) => {
      const way = pathOf(CIRCLES, m, s);
      return [way.o, ...[0, 0.25, 0.5, 0.75, 1].map((t) => along(way, t))];
    });
  if (points.length === 0) return WHOLE;
  const xs = points.map((q) => q.x);
  const ys = points.map((q) => q.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const k = Math.min(330 / (x1 - x0), 390 / (y1 - y0), 4);
  const at = (q: Pt): Pt => ({
    x: 225 + (q.x - (x0 + x1) / 2) * k,
    y: STAGE.height / 2 + (q.y - (y0 + y1) / 2) * k,
  });
  return {
    circles: CIRCLES.map((f) => f.map((o) => ({ ...at(o), r: o.r * k }))),
    unit: U * k,
  };
}

/** the dot that can be chosen nearest to a point of the canvas, if the point is near one */
export function dotAt(
  step: number,
  c: Choice,
  x: number,
  y: number,
): number | null {
  const m = moveOf(c);
  const face = STEPS[step].pick === "face";
  const { circles } = face ? closeUp(c) : WHOLE;
  let best = { i: -1, far: face ? 44 : 30 };
  c.stickers.forEach((s, i) => {
    if (!(face ? onFace(s, m) : inLayer(s, m))) return;
    const q = slotOf(circles, s.p, s.n);
    const far = Math.hypot(q.x - x, q.y - y);
    if (far < best.far) best = { i, far };
  });
  return best.i < 0 ? null : best.i;
}

// ------------------------------------------------------------------ the parts

/** the circles with the ones of the move lit, and the dots at `t` of it */
function moving(c: Choice, t: number, only?: number): CanvasOp[] {
  const m = moveOf(c);
  const dots = dotsOf(c.stickers, { move: m, t }, CIRCLES);
  const draw = (moves: boolean, k: number) =>
    dots.flatMap((d, i) =>
      d.moving === moves && i !== only ? paleDisc(d, DOT, COLOR[d.c], k) : [],
    );
  return [
    ...rings(),
    ...m.layers.flatMap((l) => ring(CIRCLES[m.axis][l + 1], AXIS[m.axis], 3)),
    ...draw(false, 0.16),
    ...draw(true, only === undefined ? 1 : 0.4),
  ];
}

/** corners, edges and the middle of a face go differently: each kind has its colour */
const KIND = ["#868e96", "#1971c2", HOT];
const kindOf = (s: Sticker): number => s.p.filter((v) => v !== 0).length - 1;

/** the dots the switch leaves, at `t` of the move, with the way of every one of them */
function shownDots(c: Choice, t: number): CanvasOp[] {
  const m = moveOf(c);
  if (c.view === "all") return moving(c, t);
  const close = c.view === "face";
  const { circles } = close ? closeUp(c) : WHOLE;
  const r = close ? DOT * 1.5 : DOT;
  const dots = dotsOf(c.stickers, { move: m, t }, circles);
  const list = c.stickers
    .map((s, i) => ({ s, at: dots[i], way: pathOf(circles, m, s) }))
    .filter(({ s }) => (close ? onFace(s, m) : inLayer(s, m)));
  const color = (s: Sticker) => (onFace(s, m) ? KIND[kindOf(s)] : AXIS[m.axis]);
  return [
    ...circles.flat().flatMap((o) => ring(o, "#e4e4ea", 1.5)),
    ...list.flatMap(({ s, way }) =>
      dashed(trail(way, 1, pale(color(s), 0.55), 2)),
    ),
    ...list.flatMap(({ s, way }) => trail(way, t, color(s), 4)),
    ...disc(circles[m.axis][0], 6, AXIS[m.axis]),
    ...list.flatMap(({ s, at }) => disc(at, r, COLOR[s.c])),
  ];
}

/** the steps about one dot of the face: what they all need, close up */
function faceDot(c: Choice) {
  const m = moveOf(c);
  const s = c.stickers[c.dot];
  const { circles, unit } = closeUp(c);
  const way = pathOf(circles, m, s);
  const others = c.stickers.flatMap((k) =>
    onFace(k, m) && k !== s
      ? paleDisc(slotOf(circles, k.p, k.n), DOT * 1.5, COLOR[k.c], 0.3)
      : [],
  );
  const still = Math.abs(way.da) < 1e-6 && Math.abs(way.r1 - way.r0) < 1e-6;
  return { m, s, circles, unit, way, others, still, r: DOT * 1.7 };
}

/** the small cube over a picture that may reach under it */
const overCube = (ops: CanvasOp[]): CanvasOp[] => [
  { op: "fillStyle", value: "#ffffff" },
  { op: "fillRect", x: STAGE.width - 172, y: 0, w: 172, h: 186 },
  ...ops,
];

/** "x = +1, z = 0": the layers a sticker of the face is in, besides its own */
const layersOf = (p: Sticker["p"], axis: number): string =>
  [0, 1, 2]
    .filter((a) => a !== axis)
    .map((a) => `${AXIS_NAME[a]} = ${p[a] > 0 ? "+1" : num(p[a], 0)}`)
    .join(", ");

/** a line from the centre to a dot, with its name */
const spoke = (o: Pt, q: Pt, color: string, t = 1): CanvasOp[] =>
  path([o, mix(o, q, t)], color, 3);

/** the way of a dot up to `t` */
const trail = (
  way: Path,
  t: number,
  color: string,
  width: number,
): CanvasOp[] =>
  path(
    Array.from({ length: 41 }, (_, i) => along(way, (i / 40) * t)),
    color,
    width,
  );

/** a name put a little farther from the centre than the dot it names */
const named = (o: Pt, q: Pt, text: string, gap = 28): CanvasOp[] => {
  const far = Math.hypot(q.x - o.x, q.y - o.y) || 1;
  const k = (far + gap) / far;
  return label(text, o.x + (q.x - o.x) * k, o.y + (q.y - o.y) * k);
};

const PAIRS: [Axis, Axis][] = [
  [1, 2],
  [0, 2],
  [0, 1],
];
const axisOf = (s: Sticker): number => s.n.findIndex((v) => v !== 0);
/** the dots in the order step 4 finds them: pair of families after pair */
const FOUND = [0, 1, 2].flatMap((c) => solved().filter((s) => axisOf(s) === c));

const FACES: { face: Face; name: string; behind: boolean }[] = [
  { face: "U", name: "верх", behind: false },
  { face: "F", name: "перед", behind: false },
  { face: "R", name: "право", behind: false },
  { face: "D", name: "низ", behind: true },
  { face: "B", name: "зад", behind: true },
  { face: "L", name: "лево", behind: true },
];

// ------------------------------------------------------------------ the steps

export const STEPS: Step[] = [
  {
    title: "Три центра",
    text: "Берём центр схемы G и откладываем от него три луча через 120°. На концах ставим центры: по одному на каждую ось куба. Все размеры считаем в шагах u, чтобы схему можно было увеличить без искажений.",
    ms: 4000,
    draw(p) {
      const at = [90, 210, 330];
      const axes = [1, 2, 0];
      return {
        ops: [
          ...dashed(
            path(
              [...axes, axes[0]].map((a) => CIRCLES[a][0]),
              p >= 1 ? FAINT : "#ffffff",
              2,
            ),
          ),
          ...axes.flatMap((a, i) => {
            const t = ease(phase(p, i, 3));
            if (t === 0) return [];
            const c = CIRCLES[a][0];
            const end = mix(G, c, t);
            return [
              ...path([G, end], AXIS[a], 3),
              ...disc(end, 6, AXIS[a]),
              ...(t < 1 ? [] : named(G, c, `${AXIS_NAME[a]}: ${at[i]}°`)),
            ];
          }),
          ...disc(G, 6, INK),
          ...label("G", G.x + 24, G.y + 4),
        ],
        lines: [
          "u: шаг между соседними окружностями",
          "x = Gx + 2,5u · cos α",
          "y = Gy − 2,5u · sin α",
          "α = 90° (ось y), 210° (z), 330° (x)",
        ],
      };
    },
  },
  {
    title: "Девять окружностей",
    text: "Вокруг каждого центра рисуем три окружности. У куба три слоя вдоль каждой оси, и каждая окружность — это один слой. Справа видно, какой именно.",
    ms: 9000,
    draw(p) {
      const order = [1, 2, 0].flatMap((axis) =>
        [2, 1, 0].map((i) => ({ axis, i })),
      );
      const now = Math.min(8, Math.floor(p * 9));
      const { axis, i } = order[now];
      const layer = i - 1;
      const c = CIRCLES[axis][i];
      return {
        ops: [
          ...order.slice(0, now + 1).flatMap((o, k) => {
            const own = CIRCLES[o.axis][o.i];
            const t = ease(phase(p, k, 9));
            return arc(
              own,
              own.r,
              -Math.PI / 2,
              -Math.PI / 2 + FULL * t,
              AXIS[o.axis],
              k === now ? 4 : 1.6,
            );
          }),
          ...[0, 1, 2].flatMap((a) => disc(CIRCLES[a][0], 5, AXIS[a])),
          ...cube(solved(), null, (s) => s.p[axis] === layer),
        ],
        lines: [
          "r = 3,5u, 4,5u и 5,5u",
          `сейчас: ось ${AXIS_NAME[axis]}, слой ${layer > 0 ? "+1" : num(layer, 0)}, r = ${num(c.r / U, 1)}u`,
          "3 оси × 3 слоя = 9 окружностей",
        ],
      };
    },
  },
  {
    title: "Где пересекаются две окружности",
    text: "Точки схемы лежат на пересечениях. Соединяем центры, находим основание перпендикуляра M, а от него по теореме Пифагора откладываем h в обе стороны. Радиусы можно менять кнопками.",
    ms: 6000,
    pick: "circles",
    draw(p, c) {
      const a = CIRCLES[1][c.ringA];
      const b = CIRCLES[2][c.ringB];
      const { d, l, h, foot, points } = crossingOf(a, b);
      const [P, Q] = points;
      const t = [0, 1, 2, 3].map((i) => ease(phase(p, i, 4)));
      return {
        ops: [
          ...rings("#e4e4ea"),
          ...ring(a, AXIS[1], 2.5),
          ...ring(b, AXIS[2], 2.5),
          ...path([a, mix(a, b, t[0])], "#9a9aa5", 2.5),
          ...(t[1] > 0 ? path([a, mix(a, foot, t[1])], HOT, 5) : []),
          ...(t[2] > 0
            ? [
                ...dashed(path([foot, mix(foot, P, t[2])], INK, 2.5)),
                ...dashed(path([foot, mix(foot, Q, t[2])], INK, 2.5)),
              ]
            : []),
          ...(t[3] > 0
            ? [
                ...path([a, mix(a, P, t[3])], AXIS[1], 3),
                ...path([b, mix(b, P, t[3])], AXIS[2], 3),
              ]
            : []),
          ...disc(a, 6, AXIS[1]),
          ...disc(b, 6, AXIS[2]),
          ...label("A", a.x + 4, a.y - 22, AXIS[1]),
          ...label("B", b.x - 22, b.y + 14, AXIS[2]),
          ...(t[1] >= 1
            ? [
                ...disc(foot, 5, HOT),
                ...label("M", foot.x + 20, foot.y + 16, HOT),
              ]
            : []),
          ...(t[2] >= 1
            ? points.flatMap((q, i) => [
                ...disc(q, DOT, "#ffffff"),
                ...named(foot, q, i ? "Q" : "P"),
              ])
            : []),
        ],
        lines: [
          `d = |AB| = ${inU(d)}`,
          `l = |AM| = (r₁² − r₂² + d²) / 2d = ${inU(l)}`,
          `h = √(r₁² − l²) = ${inU(h)}`,
          "P, Q = M ± h · (перпендикуляр к AB)",
        ],
      };
    },
  },
  {
    title: "Все 54 точки",
    text: "Берём по две окружности из разных семейств и находим их пересечения. Точек получается ровно столько, сколько наклеек на кубе.",
    ms: 7000,
    draw(p) {
      const count = Math.round(p * 54);
      const pair = PAIRS[Math.min(2, Math.floor(Math.max(0, count - 1) / 18))];
      return {
        ops: [
          ...rings(),
          ...pair.flatMap((a) =>
            CIRCLES[a].flatMap((c) => ring(c, AXIS[a], 2.5)),
          ),
          ...FOUND.slice(0, count).flatMap((s, i) =>
            disc(
              slotOf(CIRCLES, s.p, s.n),
              DOT,
              i === count - 1 && p < 1 ? HOT : "#ffffff",
            ),
          ),
        ],
        lines: [
          "3 пары семейств × 9 пар окружностей × 2 точки = 54",
          `сейчас семейства ${pair.map((a) => AXIS_NAME[a]).join(" и ")}`,
          `найдено точек: ${count}`,
        ],
      };
    },
  },
  {
    title: "Какая точка — какая наклейка",
    text: "Наклейка лежит сразу в двух слоях, поэтому её место — пересечение двух окружностей. Пересечений два: ближнее к центру третьей оси — это верх, перед или право, дальнее — противоположная грань.",
    ms: 8000,
    draw(p) {
      const now = Math.min(5, Math.floor(p * 6));
      const { face, name, behind } = FACES[now];
      const done = p >= 1 ? 6 : now;
      const own = solved().filter((s) => s.c === face);
      const axis = axisOf(own[0]);
      const centre = CIRCLES[axis][0];
      const mid = own[4];
      return {
        ops: [
          ...rings(),
          ...solved().flatMap((s) => {
            const q = slotOf(CIRCLES, s.p, s.n);
            const at = FACES.findIndex((f) => f.face === s.c);
            if (at === now) return disc(q, DOT + 1, COLOR[s.c]);
            return at < done
              ? paleDisc(q, DOT, COLOR[s.c], p >= 1 ? 1 : 0.3)
              : disc(q, DOT, "#ffffff", FAINT);
          }),
          ...(p < 1
            ? dashed(
                path([centre, slotOf(CIRCLES, mid.p, mid.n)], AXIS[axis], 2.5),
              )
            : []),
          ...disc(centre, 6, AXIS[axis]),
          ...cube(
            solved(),
            null,
            (s) => p >= 1 || s.c === face,
            p < 1 && behind,
          ),
        ],
        lines: [
          `сейчас: ${name} (${face}), третья ось ${AXIS_NAME[axis]}`,
          `до её центра ${behind ? "далеко → низ, зад, лево" : "близко → верх, перед, право"}`,
          "место = (слой по 1-й оси, слой по 2-й, грань)",
        ],
      };
    },
  },
  {
    title: "Что едет при повороте",
    text: "Окружности стоят, едут только точки повёрнутого слоя: 12 на его окружности и, если слой крайний, ещё 9 на самой грани. Выберите ход и сравните с кубом.",
    ms: 4000,
    loop: true,
    pick: "move",
    view: "all",
    draw(p, c) {
      const m = moveOf(c);
      const t = ease(p);
      const all = c.stickers.filter((s) => inLayer(s, m));
      const onRing = all.filter((s) => s.n[m.axis] === 0).length;
      return {
        ops: [
          ...shownDots(c, t),
          ...overCube(cube(c.stickers, { move: m, t }, (s) => inLayer(s, m))),
        ],
        lines: [
          `ход ${MOVES.find((v) => v.name === c.move)?.label}: вокруг оси ${AXIS_NAME[m.axis]} на 90°`,
          `на окружностях: ${onRing}`,
          `на гранях: ${all.length - onRing}`,
          `всего едет точек: ${all.length}`,
        ],
      };
    },
  },
  {
    title: "Откуда и куда едет точка",
    text: "Считаем, где точка сейчас (A) и где окажется после хода (B). Оба места записываем через угол и расстояние от центра O. Нажмите на другую точку, чтобы следить за ней. Сначала возьмём точку на окружности, с ней проще.",
    ms: 5000,
    pick: "dot",
    draw(p, c) {
      const m = moveOf(c);
      const s = c.stickers[c.dot];
      const way = pathOf(CIRCLES, m, s);
      const [A, B] = [along(way, 0), along(way, 1)];
      const t = [0, 1, 2].map((i) => ease(phase(p, i, 3)));
      const still = Math.hypot(A.x - B.x, A.y - B.y) < 1;
      return {
        ops: [
          ...moving(c, 0, c.dot),
          ...spoke(way.o, A, INK, t[0]),
          ...(t[1] > 0 ? spoke(way.o, B, HOT, t[1]) : []),
          ...(t[2] > 0
            ? arc(way.o, 44, way.a0, way.a0 + way.da * t[2], HOT, 5)
            : []),
          ...(t[2] > 0 ? dashed(trail(way, t[2], HOT, 3)) : []),
          ...disc(way.o, 6, AXIS[m.axis]),
          ...label("O", way.o.x - 20, way.o.y + 18),
          ...(t[1] >= 1 && !still
            ? [...disc(B, DOT, "#ffffff", HOT), ...named(way.o, B, "B")]
            : []),
          ...disc(A, DOT + 2, COLOR[s.c]),
          ...named(way.o, A, still ? "A = B" : "A"),
          ...cube(c.stickers, null, (k) => k === s, isBehind(s)),
        ],
        lines: [
          `A: θ₀ = ${deg(way.a0)}, r₀ = ${inU(way.r0)}`,
          `B: θ₁ = ${deg(way.a0 + way.da)}, r₁ = ${inU(way.r1)}`,
          `Δθ = ${deg(way.da)}, Δr = ${inU(way.r1 - way.r0)}`,
          way.da < 0
            ? "Δθ < 0: едет против часовой стрелки"
            : "Δθ > 0: едет по часовой стрелке",
        ],
      };
    },
  },
  {
    title: "Положение в любой момент",
    text: "Это и есть вся анимация: угол и расстояние равномерно меняются от A до B. У точки на окружности расстояние не меняется, поэтому она скользит точно по линии. Подвигайте ползунок.",
    ms: 5000,
    loop: true,
    pick: "dot",
    draw(p, c) {
      const m = moveOf(c);
      const s = c.stickers[c.dot];
      const way = pathOf(CIRCLES, m, s);
      const q = along(way, p);
      return {
        ops: [
          ...moving(c, p, c.dot),
          ...dashed(trail(way, 1, "#f3a683", 2)),
          ...trail(way, p, HOT, 5),
          ...spoke(way.o, q, INK),
          ...arc(way.o, 44, way.a0, way.a0 + way.da * p, HOT, 4),
          ...disc(way.o, 6, AXIS[m.axis]),
          ...disc(q, DOT + 2, COLOR[s.c]),
          ...cube(c.stickers, { move: m, t: p }, (k) => k === s, isBehind(s)),
        ],
        lines: [
          `t = ${num(p)}`,
          `θ = θ₀ + Δθ · t = ${deg(way.a0 + way.da * p)}`,
          `r = r₀ + Δr · t = ${inU(way.r0 + (way.r1 - way.r0) * p)}`,
          "x = Ox + r · cos θ,  y = Oy + r · sin θ",
        ],
      };
    },
  },
  {
    title: "Точки грани: откуда и куда",
    text: "Девять точек самой грани не лежат на повёрнутой окружности. Но их места — тоже пересечения окружностей. Ход меняет слои наклейки, значит, меняется и пара окружностей. Было пересечение A, станет B.",
    ms: 8000,
    pick: "face",
    draw(p, c) {
      const { m, s, circles, unit, way, others, still, r } = faceDot(c);
      const p2 = turnedPlace(s, m);
      const t = [0, 1, 2, 3].map((i) => ease(phase(p, i, 4)));
      const [A, B] = [along(way, 0), along(way, 1)];
      const through = (place: Sticker["p"], color: string, k: number) =>
        [0, 1, 2]
          .filter((a) => a !== m.axis)
          .flatMap((a) => {
            const o = circles[a][place[a] + 1];
            return arc(o, o.r, -Math.PI / 2, -Math.PI / 2 + FULL * k, color, 3);
          });
      return {
        ops: [
          ...circles.flat().flatMap((o) => ring(o, "#e4e4ea", 1.5)),
          ...others,
          ...(t[0] > 0 ? through(s.p, "#1971c2", t[0]) : []),
          ...(t[1] > 0 && !still ? through(p2, HOT, t[1]) : []),
          ...(t[2] > 0 ? spoke(way.o, A, "#1971c2", t[2]) : []),
          ...(t[3] > 0 && !still ? spoke(way.o, B, HOT, t[3]) : []),
          ...disc(way.o, 7, AXIS[m.axis]),
          ...label("O", way.o.x - 4, way.o.y + 26),
          ...(t[1] >= 1 && !still
            ? [...disc(B, r, "#ffffff", HOT), ...label("B", B.x, B.y, HOT)]
            : []),
          ...disc(A, r, COLOR[s.c]),
          ...label("A", A.x, A.y, "#1971c2"),
          ...overCube(cube(c.stickers, null, (k) => k === s, isBehind(s))),
        ],
        lines: [
          `A: слои ${layersOf(s.p, m.axis)}`,
          `B: слои ${layersOf(p2, m.axis)}`,
          `|OA| = r₀ = ${inU(way.r0, unit)}`,
          still
            ? "слои те же: эта точка стоит на месте"
            : `|OB| = r₁ = ${inU(way.r1, unit)}: расстояние другое!`,
        ],
      };
    },
  },
  {
    title: "Два движения сразу",
    text: "Пустой кружок просто поворачивается вокруг центра по пунктирной окружности. Точка всегда на том же луче, но ещё скользит вдоль него: зелёный отрезок растёт от 0 до Δr. Вместе это и даёт её дугу.",
    ms: 5000,
    loop: true,
    pick: "face",
    draw(p, c) {
      const { m, s, unit, way, others, still, r } = faceDot(c);
      const a = way.a0 + way.da * p;
      const ray = (far: number): Pt => ({
        x: way.o.x + far * Math.cos(a),
        y: way.o.y + far * Math.sin(a),
      });
      const now = way.r0 + (way.r1 - way.r0) * p;
      const [ghost, q] = [ray(way.r0), ray(now)];
      const [A, B] = [along(way, 0), along(way, 1)];
      const GREEN = "#2b8a3e";
      return {
        ops: [
          ...others,
          ...dashed(ring({ ...way.o, r: way.r0 }, "#868e96", 2)),
          ...dashed(ring({ ...way.o, r: way.r1 }, "#f3a683", 2)),
          ...dashed(trail(way, 1, "#f3a683", 2)),
          ...trail(way, p, HOT, 5),
          ...disc(A, 5, "#868e96"),
          ...disc(B, 5, HOT),
          ...(still ? [] : [...named(way.o, A, "A"), ...named(way.o, B, "B")]),
          ...path([way.o, ray(Math.max(way.r0, now))], "#adb5bd", 2),
          ...arc(way.o, 30, way.a0, a, HOT, 4),
          ...disc(way.o, 7, AXIS[m.axis]),
          ...dashed(ring({ ...ghost, r }, "#495057", 2.5)),
          ...disc(q, r, COLOR[s.c]),
          ...path([ghost, q], GREEN, 7),
          ...overCube(
            cube(c.stickers, { move: m, t: p }, (k) => k === s, isBehind(s)),
          ),
        ],
        lines: [
          `t = ${num(p)}`,
          `1. поворот: Δθ · t = ${deg(way.da * p)} из ${deg(way.da)}`,
          `2. вдоль луча: Δr · t = ${inU((way.r1 - way.r0) * p, unit)} из ${inU(way.r1 - way.r0, unit)}`,
          `r = ${inU(way.r0, unit)} → ${inU(now, unit)}`,
        ],
      };
    },
  },
  {
    title: "Строим траекторию по точкам",
    text: "Делим ход на четыре части. За каждую угол меняется на четверть Δθ, а расстояние — на четверть Δr. Откладываем пять лучей и соединяем концы: это и есть траектория.",
    ms: 8000,
    pick: "face",
    draw(p, c) {
      const { m, s, unit, way, others, r } = faceDot(c);
      const marks = [0, 0.25, 0.5, 0.75, 1];
      const t = ease(phase(p, 5, 6));
      const now = marks.filter((_, i) => phase(p, i, 6) > 0);
      return {
        ops: [
          ...others,
          ...now.flatMap((v, i) =>
            spoke(way.o, along(way, v), "#74a9d8", ease(phase(p, i, 6))),
          ),
          ...(t > 0 ? trail(way, t, HOT, 6) : []),
          ...disc(way.o, 7, AXIS[m.axis]),
          ...label("O", way.o.x - 4, way.o.y + 26),
          ...now.flatMap((v, i) => {
            if (phase(p, i, 6) < 1) return [];
            const q = along(way, v);
            return v === 0
              ? disc(q, r, COLOR[s.c])
              : disc(q, 8, v === 1 ? HOT : "#1971c2");
          }),
          ...(t > 0 ? disc(along(way, t), r, COLOR[s.c]) : []),
          ...now.flatMap((v, i) =>
            phase(p, i, 6) < 1
              ? []
              : named(
                  way.o,
                  along(way, v),
                  ["0", "¼", "½", "¾", "1"][i],
                  v % 1 ? 28 : 38,
                ),
          ),
          ...overCube(
            cube(c.stickers, { move: m, t }, (k) => k === s, isBehind(s)),
          ),
        ],
        lines: [
          `${"t".padEnd(6)}${"θ".padStart(5)}${"r".padStart(9)}`,
          ...marks.map((v, i) =>
            phase(p, i, 6) > 0
              ? `${num(v).padEnd(6)}${deg(way.a0 + way.da * v).padStart(6)}${inU(way.r0 + (way.r1 - way.r0) * v, unit).padStart(9)}`
              : num(v),
          ),
        ],
      };
    },
  },
  {
    title: "Все девять точек вместе",
    text: "У каждой точки своя дуга, но центр и время общие. Углы переходят в углы, рёбра в рёбра, середина стоит. Кнопками ниже можно оставить только нужные точки.",
    ms: 4000,
    loop: true,
    pick: "move",
    view: "face",
    draw(p, c) {
      const m = moveOf(c);
      const t = ease(p);
      const face = c.stickers.filter((s) => onFace(s, m));
      const count = (kind: number) =>
        face.filter((s) => kindOf(s) === kind).length;
      return {
        ops: [
          ...shownDots(c, t),
          ...overCube(
            cube(c.stickers, { move: m, t }, (s) =>
              c.view === "face" ? onFace(s, m) : inLayer(s, m),
            ),
          ),
        ],
        lines: face.length
          ? [
              `углы: ${count(2)}, оранжевые дуги`,
              `рёбра: ${count(1)}, синие дуги`,
              `середина: ${count(0)}, стоит на месте`,
              `t = ${num(p)}`,
            ]
          : [
              "у среднего слоя нет своей грани:",
              "едут только точки на окружности",
            ],
      };
    },
  },
  {
    title: "Плавный старт и остановка",
    text: "Если менять t равномерно, точки дёргаются в начале и в конце. Поэтому время сначала пропускаем через кривую: она медленно разгоняется и мягко тормозит.",
    ms: 3000,
    loop: true,
    draw(p) {
      const box = { x: 130, y: 30, w: 360, h: 270 };
      const at = (t: number, v: number): Pt => ({
        x: box.x + box.w * t,
        y: box.y + box.h * (1 - v),
      });
      const curve = Array.from({ length: 61 }, (_, i) =>
        at(i / 60, ease(i / 60)),
      );
      const track = (y: number, v: number, name: string, color: string) => [
        ...label(name, 310, y - 30, color, 18),
        ...path(
          [
            { x: box.x, y },
            { x: box.x + box.w, y },
          ],
          FAINT,
          3,
        ),
        ...disc({ x: box.x + box.w * v, y }, 13, color),
      ];
      return {
        ops: [
          ...path([at(0, 1), at(0, 0), at(1, 0)], INK, 2),
          ...dashed(path([at(0, 0), at(1, 1)], "#9a9aa5", 2)),
          ...path(curve, HOT, 4),
          ...dashed(path([at(p, 0), at(p, ease(p)), at(0, ease(p))], HOT, 1.5)),
          ...disc(at(p, p), 6, "#9a9aa5"),
          ...disc(at(p, ease(p)), 8, HOT),
          ...label("время", 450, box.y + box.h + 20, INK, 16),
          ...label("путь", box.x - 34, box.y + 12, INK, 16),
          ...track(388, p, "равномерно", "#9a9aa5"),
          ...track(464, ease(p), "плавно", HOT),
        ],
        lines: [
          "плавно(t) = t² · (3 − 2t)",
          `t = ${num(p)} → ${num(ease(p))}`,
          "0 → 0,  ½ → ½,  1 → 1",
        ],
      };
    },
  },
  {
    title: "Всё вместе",
    text: "Браузер просит новый кадр около 60 раз в секунду. Каждый раз прибавляем прошедшее время к t, пересчитываем точки и рисуем заново. Когда t доходит до 1, меняем состояние куба и ждём следующий ход.",
    ms: 1500,
    loop: true,
    pick: "move",
    draw(p, c) {
      const m = moveOf(c);
      const t = ease(p);
      const dots = dotsOf(c.stickers, { move: m, t }, CIRCLES);
      return {
        ops: [
          ...rings("#8a8a8a"),
          ...[false, true].flatMap((moves) =>
            dots.flatMap((d) =>
              d.moving === moves ? disc(d, DOT, COLOR[d.c]) : [],
            ),
          ),
          ...cube(c.stickers, { move: m, t }),
        ],
        lines: [
          "t = t + dt / длительность",
          "k = t² · (3 − 2t)",
          "θ = θ₀ + Δθ · k,  r = r₀ + Δr · k",
          `t = ${num(p)},  k = ${num(t)}`,
        ],
      };
    },
  },
];

/** the cubie place a sticker goes to with the move */
function turnedPlace(s: Sticker, m: Move): Sticker["p"] {
  return rotate(s.p, AXES[m.axis], angleOf(m, 1)).map(
    (v) => Math.round(v) + 0,
  ) as unknown as Sticker["p"];
}

/** is the sticker on a side the small cube shows only from behind? */
function isBehind(s: Sticker): boolean {
  return FACES.some((f) => f.behind && f.face === faceNow(s));
}

/** the picture of a step on white */
export function pictureOf(step: number, p: number, c: Choice): Picture {
  const { ops, lines } = STEPS[step].draw(p, c);
  return {
    ops: [
      { op: "fillStyle", value: "#ffffff" },
      { op: "fillRect", x: 0, y: 0, w: STAGE.width, h: STAGE.height },
      { op: "lineCap", value: "round" },
      { op: "lineJoin", value: "round" },
      ...ops,
    ],
    lines,
  };
}
