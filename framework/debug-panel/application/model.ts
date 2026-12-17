import type { Recording, Wire, Frame } from "./recording.ts";
import { frames, ingest, maskKeys, MAX_STEPS } from "./recording.ts";

export type State = {
  records: Recording[];
  id: string;
  mode: "Live" | "Example" | "Offline" | "Connecting" | "Disconnected";
  tab: string;
  cursor: number;
  speed: number;
  playing: boolean;
  follow: boolean;
  selected: string | null;
  component: string;
  folded: string[];
  collapsed: string[];
  expanded: string[];
  drawer: "left" | "right" | null;
  left: boolean;
  right: boolean;
  solo: boolean;
  horizontal: boolean;
  zoom: number;
  query: string;
  plugin: string;
  limit: number;
  why: boolean;
  change: number | null;
  appView: string;
  mask: string;
  exporting: boolean;
  notice: string;
};
export function initial(horizontal = false): State {
  return {
    records: [],
    id: "",
    mode: "Connecting",
    tab: "flow",
    cursor: 0,
    speed: 1,
    playing: false,
    follow: true,
    selected: null,
    component: "",
    folded: [],
    collapsed: [],
    expanded: [],
    drawer: null,
    left: true,
    right: true,
    solo: false,
    horizontal,
    zoom: 100,
    query: "",
    plugin: "",
    limit: 200,
    why: false,
    change: null,
    appView: "info",
    mask: maskKeys,
    exporting: false,
    notice: "",
  };
}
export function current(s: State) {
  return s.records.find((r) => r.info.id === s.id) ?? s.records[0];
}
const cache = new WeakMap<Recording, Frame[]>();
export function timeline(s: State) {
  const r = current(s);
  if (!r) return [];
  if (!cache.has(r)) cache.set(r, frames(r));
  return cache.get(r)!;
}
export function ingestWire(s: State, wire: Wire, mode: State["mode"] = "Live") {
  const previous = timeline(s)[s.cursor];
  const records = ingest(s.records, wire);
  const next = { ...s, records, mode };
  const r = current(next);
  if (!r) return next;
  next.id = r.info.id;
  const all = timeline(next);
  const follow = s.follow && s.tab === "flow" && !s.playing;
  next.cursor = follow
    ? Math.max(0, all.length - 1)
    : Math.max(
        0,
        all.findIndex((f) => f.key === previous?.key),
      );
  if (s.change !== null && s.tab === "travel" && mode === "Live")
    next.change = null;
  return next;
}
export const toggle = (list: string[], key: string) =>
  list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
export function navigate(s: State, key: string) {
  const idx = timeline(s).findIndex((f) => f.key === key);
  return idx === -1
    ? s
    : {
        ...s,
        cursor: idx,
        playing: false,
        follow: false,
        selected: null,
        why: false,
        expanded: [],
      };
}
export function start(s: State, record: Recording, mode: State["mode"]) {
  const next = {
    ...initial(s.horizontal),
    records: [record],
    id: record.info.id,
    mode,
    mask: s.mask,
    follow: false,
  };
  const all = timeline(next);
  next.cursor = Math.max(
    0,
    all.findLastIndex(
      (f) => f.step === record.steps[0] && f.phase === "Capture",
    ),
  );
  return next;
}
