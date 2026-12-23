import type { TestDraft } from "./generate.ts";
import { isolate, type Isolation, type Perspective } from "./causality.ts";
import type { Inspection } from "../agent/pavlus-debug-agent.ts";
import type { Recording, Wire, Frame, Step } from "./recording.ts";
import {
  causeIndex,
  frames,
  ingest,
  maskKeys,
  messageKey,
  MAX_STEPS,
} from "./recording.ts";

export type State = {
  records: Recording[];
  id: string;
  mode: "Live" | "Example" | "Offline" | "Connecting" | "Disconnected";
  tab: string;
  perspective: Perspective;
  isolated?: Isolation;
  input: boolean;
  picking: boolean;
  inspection?: Inspection;
  cursor: number;
  speed: number;
  playing: boolean;
  follow: boolean;
  selected: string | null;
  component: string;
  pluginOffsets: Record<string, { x: number; y: number }>;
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
  testDraft?: TestDraft;
  notice: string;
};
export function initial(horizontal = false): State {
  return {
    records: [],
    id: "",
    mode: "Connecting",
    tab: "flow",
    perspective: "all",
    input: false,
    picking: false,
    cursor: 0,
    speed: 1,
    playing: false,
    follow: true,
    selected: null,
    component: "",
    pluginOffsets: {},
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
  if (r.info.fullstack && !s.records.length && mode === "Live")
    next.tab = "causality";
  next.id = r.info.id;
  const all = timeline(next);
  let fallback: string | undefined;
  let fallbackInput = false;
  if (s.isolated) {
    const index = causeIndex(r);
    const { anchor, end } = s.isolated;
    const node = index.nodes.get(anchor);
    if (!node) {
      next.isolated = undefined;
      next.notice = "The isolated call left the recording.";
      next.follow = true;
    } else {
      fallback = node.effect?.uid ?? messageKey(node.step);
      fallbackInput = node.kind === "Input";
      // Keep replies already on the line. Until one arrives, a terminal
      // effect is provisional unless the developer selected it explicitly.
      const tip = index.nodes.get(end);
      const start =
        tip?.effect && end !== anchor && previous?.key !== end
          ? messageKey(tip.step)
          : (tip?.key ?? anchor);
      const extended = isolate(index, anchor, start);
      const { viewKey } = s.isolated;
      if (viewKey && !index.nodes.has(viewKey))
        next.isolated = { ...extended, viewKey: anchor };
      else if (extended.end !== end)
        next.isolated = { ...s.isolated, end: extended.end };
    }
  }
  const follow =
    next.follow &&
    (next.tab === "flow" || next.tab === "causality") &&
    !s.playing;
  const previousIndex = follow
    ? all.length - 1
    : all.findIndex((f) => f.key === previous?.key);
  next.cursor = Math.max(
    0,
    previousIndex < 0 && next.isolated
      ? all.findIndex((f) => f.key === fallback)
      : previousIndex,
  );
  if (previousIndex < 0) next.input = fallbackInput;
  else if (follow || previous?.step.seq !== all[next.cursor]?.step.seq)
    next.input = false;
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
        input: false,
        inspection: undefined,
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

// A component selected in the tree can have its most recent call in a
// different step. Never substitute a sibling when that component is idle.
export function playgroundTarget(s: State, frame?: Frame) {
  if (s.mode !== "Live") return;
  const path =
    s.selected ??
    (frame?.step.effects[frame.index ?? -1]?.scope || frame?.path || undefined);
  const matches = (step: Step) =>
    step.playground?.length &&
    (path === undefined || step.playground.includes(path));
  const step =
    frame && matches(frame.step)
      ? frame.step
      : path !== undefined
        ? current(s)?.steps.findLast(matches)
        : undefined;
  if (step) return { seq: step.seq, path };
}
