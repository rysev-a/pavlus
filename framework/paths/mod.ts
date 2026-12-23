/** `"user.email"` or `["user", "email"]`. Numeric segments index arrays. */
export type Path = string | readonly (string | number)[];

export const segments = (p: Path): (string | number)[] =>
  typeof p === "string" ? (p === "" ? [] : p.split(".")) : [...p];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/** Reads a value; `exists` tells `undefined` apart from "not there". */
export function getIn(
  state: unknown,
  path: Path,
): { exists: boolean; value: unknown } {
  let cur = state;
  for (const seg of segments(path)) {
    if (!isObj(cur) || !(seg in cur))
      return { exists: false, value: undefined };
    cur = (cur as Record<string | number, unknown>)[seg];
  }
  return { exists: true, value: cur };
}

export function setAt(
  state: unknown,
  segs: (string | number)[],
  value: unknown,
): unknown {
  if (segs.length === 0) return value;
  const [head, ...rest] = segs;
  const base: Record<string | number, unknown> | unknown[] = isObj(state)
    ? state
    : /^\d+$/.test(String(head))
      ? []
      : {};
  const child = (base as Record<string | number, unknown>)[head];
  const next = setAt(child, rest, value);
  if (next === child && head in base) return state;
  if (Array.isArray(base)) {
    const copy: unknown[] = [...base];
    copy[Number(head)] = next;
    return copy;
  }
  return { ...base, [head]: next };
}

export function removeAt(state: unknown, segs: (string | number)[]): unknown {
  if (segs.length === 0) return undefined;
  if (!isObj(state)) return state;
  const [head, ...rest] = segs;
  if (!(head in state)) return state;
  if (rest.length === 0) {
    if (Array.isArray(state)) return state.filter((_, i) => i !== Number(head));
    const { [head]: _removed, ...others } = state as Record<string, unknown>;
    return others;
  }
  const child = (state as Record<string | number, unknown>)[head];
  const next = removeAt(child, rest);
  if (next === child) return state;
  if (Array.isArray(state)) {
    const copy = [...state];
    copy[Number(head)] = next;
    return copy;
  }
  return { ...state, [head]: next };
}

export function mergeAt(
  state: unknown,
  segs: (string | number)[],
  value: Record<string, unknown>,
): unknown {
  const cur = getIn(state, segs).value;
  return setAt(state, segs, { ...(isObj(cur) ? cur : {}), ...value });
}
