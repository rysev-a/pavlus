// The cube as data: 54 stickers, each with the position of its cubie and the
// face it looks at. A move rotates the stickers of its layers by a quarter turn
// — one face, a middle slice, or the whole cube — so there is no permutation
// table to get wrong. Everything here is pure.

export type Vec = readonly [number, number, number];
export type Face = "U" | "D" | "F" | "B" | "R" | "L";

export interface Sticker {
  /** cubie coordinates, each -1, 0 or 1 */
  p: Vec;
  /** the unit normal of the face the sticker is on */
  n: Vec;
  /** the colour it started with: the face it belongs on in a solved cube */
  c: Face;
}

export const FACES: Face[] = ["U", "L", "F", "R", "B", "D"];

export const NORMAL: Record<Face, Vec> = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

/** the colours of the reference animation: yellow on top, magenta in front, cyan on the right */
export const COLOR: Record<Face, string> = {
  U: "#ffff00",
  D: "#ff0000",
  F: "#ff00ff",
  B: "#0000ff",
  R: "#00ffff",
  L: "#00ff00",
};

const faceOf = (n: Vec): Face =>
  FACES.find((f) => NORMAL[f].every((v, i) => v === n[i])) as Face;

export function solved(): Sticker[] {
  const out: Sticker[] = [];
  for (const f of FACES) {
    const n = NORMAL[f];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const p: Vec = [x, y, z];
          if (n[0] * x + n[1] * y + n[2] * z === 1) out.push({ p, n, c: f });
        }
  }
  return out;
}

const clean = (v: number): number => (Object.is(v, -0) ? 0 : Math.round(v));

/** Rotates `v` about the unit `axis` by `angle` radians (right-handed). */
export function rotate(
  v: Vec,
  axis: Vec,
  angle: number,
): [number, number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
  const cr = [
    axis[1] * v[2] - axis[2] * v[1],
    axis[2] * v[0] - axis[0] * v[2],
    axis[0] * v[1] - axis[1] * v[0],
  ];
  return [0, 1, 2].map((i) => v[i] * c + cr[i] * s + axis[i] * d * (1 - c)) as [
    number,
    number,
    number,
  ];
}

export type Axis = 0 | 1 | 2;

/** the unit vector of each axis: x, y, z */
export const AXES: readonly Vec[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export interface Move {
  /** the axis the layers turn about: 0 = x, 1 = y, 2 = z */
  axis: Axis;
  /** the layers that turn, by their coordinate on the axis: [1] is a face, [0] a middle slice, all three the whole cube */
  layers: readonly number[];
  /** a quarter turn, right-handed about the positive axis (1) or the other way (-1) */
  turn: 1 | -1;
}

const WHOLE = [-1, 0, 1];

/**
 * What a plain letter turns. A face turns clockwise as seen from outside it; a
 * middle slice follows the face it is named after (M: L, E: D, S: F) and so
 * does the whole cube (x: R, y: U, z: F).
 */
const LETTERS: Record<string, Move> = {
  R: { axis: 0, layers: [1], turn: -1 },
  L: { axis: 0, layers: [-1], turn: 1 },
  M: { axis: 0, layers: [0], turn: 1 },
  x: { axis: 0, layers: WHOLE, turn: -1 },
  U: { axis: 1, layers: [1], turn: -1 },
  D: { axis: 1, layers: [-1], turn: 1 },
  E: { axis: 1, layers: [0], turn: 1 },
  y: { axis: 1, layers: WHOLE, turn: -1 },
  F: { axis: 2, layers: [1], turn: -1 },
  B: { axis: 2, layers: [-1], turn: 1 },
  S: { axis: 2, layers: [0], turn: -1 },
  z: { axis: 2, layers: WHOLE, turn: -1 },
};

/** "R", "R'", a slice ("M", "E", "S") or the whole cube ("x", "y", "z"), each with or without the prime */
export function parseMove(name: string): Move | null {
  const m = /^([UDFBRLMESxyz])('?)$/.exec(name);
  if (!m) return null;
  const plain = LETTERS[m[1]];
  return m[2] ? { ...plain, turn: -plain.turn as 1 | -1 } : plain;
}

/** The name of the move that turns one layer: `layer` is its coordinate on the axis. */
export const layerMove = (axis: Axis, layer: number, turn: 1 | -1): string => {
  const [letter, plain] = Object.entries(LETTERS).find(
    ([, m]) =>
      m.axis === axis && m.layers.length === 1 && m.layers[0] === layer,
  ) as [string, Move];
  return plain.turn === turn ? letter : `${letter}'`;
};

export const inverse = (name: string): string =>
  name.endsWith("'") ? name.slice(0, -1) : `${name}'`;

/** Is the cubie at `p` in a layer the move turns? */
export const inLayer = (s: { p: Vec }, m: Move): boolean =>
  m.layers.includes(s.p[m.axis]);

/** The angle (radians, right-handed about the move's axis) of a move turned by `t` of its way. */
export const angleOf = (m: Move, t: number): number =>
  m.turn * (Math.PI / 2) * t;

/** The stickers after a whole move. */
export function apply(stickers: Sticker[], name: string): Sticker[] {
  const m = parseMove(name);
  if (!m) return stickers;
  const axis = AXES[m.axis];
  const a = angleOf(m, 1);
  return stickers.map((s) =>
    inLayer(s, m)
      ? {
          ...s,
          p: rotate(s.p, axis, a).map(clean) as unknown as Vec,
          n: rotate(s.n, axis, a).map(clean) as unknown as Vec,
        }
      : s,
  );
}

export const applyAll = (stickers: Sticker[], moves: string[]): Sticker[] =>
  moves.reduce(apply, stickers);

export const isSolved = (stickers: Sticker[]): boolean =>
  FACES.every((f) => {
    const own = stickers.filter((s) => faceOf(s.n) === f);
    return own.every((s) => s.c === own[0].c);
  });

/** The face a sticker is looking at now. */
export const faceNow = (s: Sticker): Face => faceOf(s.n);

const MOVES = FACES.flatMap((f) => [f, `${f}'`]);

/** A scramble of `length` moves from a seed: [moves, next seed]. Never turns the same face twice in a row. */
export function scramble(seed: number, length = 20): [string[], number] {
  const moves: string[] = [];
  let s = seed >>> 0;
  while (moves.length < length) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const move = MOVES[(s >>> 16) % MOVES.length];
    if (moves.length && moves[moves.length - 1][0] === move[0]) continue;
    moves.push(move);
  }
  return [moves, s];
}
