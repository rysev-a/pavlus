import type { Effect, Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { svgEffector as svg } from "@pavlus/client/plugins/svg";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import {
  initial,
  current,
  navigate,
  timeline,
  toggle,
  start,
  ingestWire,
  type State,
} from "./model.ts";
import { type Wire, type Recording, stringify } from "./recording.ts";
import { graph } from "./graph.ts";
import { present } from "./present.ts";
import view from "./panel.pavlus";

export const diagram = (s: State) =>
  graph(current(s), timeline(s)[s.cursor], s.selected, s.folded, s.horizontal);
const io = (type: string, data?: unknown) => ({ plugin: "panel", type, data });
const camera = (type: string, data?: unknown) => ({
  plugin: "camera",
  type,
  data,
});
const bridge = (type: string, appId?: string, steps?: number) => ({
  plugin: "bridge",
  type,
  appId,
  steps,
});
const duration = (s: State) => 1100 / s.speed;
const follow = (s: State, cursor: number) => ({
  ...s,
  cursor: Math.max(0, Math.min(cursor, timeline(s).length - 1)),
  follow: false,
  selected: null,
  why: false,
  expanded: [],
});

function commit(prev: State, s: State, more: Effect[] = []) {
  const effects: Effect[] = [
    store.set("", s),
    DomPlugin.update(view.diff(present(prev), present(s))),
  ];
  const changed =
    prev.cursor !== s.cursor ||
    current(s) !== current(prev) ||
    prev.tab !== s.tab ||
    prev.selected !== s.selected ||
    prev.folded !== s.folded;
  const playback =
    prev.playing !== s.playing ||
    prev.speed !== s.speed ||
    prev.cursor !== s.cursor;
  const reflow = prev.horizontal !== s.horizontal;
  if (s.tab === "flow" && (changed || playback || reflow)) {
    effects.push(
      svg.update("#diagram", diagram(s)),
      reflow ? camera("reflow") : camera("move", duration(s)),
    );
  }
  if (playback)
    effects.push(
      s.playing
        ? time.setTimeout("step", duration(s), "tick")
        : time.cancel("step"),
    );
  if (changed) effects.push(io("reveal"));
  return effects.concat(more);
}

export function panel(m: Message, s: State): Effect[] {
  const value =
    m.id === "node" || m.id === "foldNode"
      ? (m.payload as { path: string }).path
      : String(m.payload ?? m.event?.value ?? "");
  const r = current(s),
    all = timeline(s),
    last = Math.max(0, all.length - 1);
  const set = (change: Partial<State>, ...effects: Effect[]) =>
    commit(s, { ...s, ...change }, effects);
  const go = (cursor: number, playing = false) =>
    commit(s, { ...follow(s, cursor), playing });
  const id = r?.info.id;
  const jump = (key: string) => {
    if (/^h[0-9]+$/.test(key)) {
      const i = Number(key.slice(1));
      if (s.mode === "Live" && r) {
        const diff = r.history.length - 1 - i;
        if (diff)
          return [bridge(diff > 0 ? "undo" : "redo", id, Math.abs(diff))];
      }
      return set({ tab: "travel", change: i, expanded: [] });
    }
    const next = navigate(s, key);
    return commit(s, {
      ...next,
      drawer: null,
      tab: s.tab === "application" ? "console" : s.tab,
      right: true,
      component: s.tab === "application" ? "" : s.component,
    });
  };
  switch (m.id) {
    case "wire": {
      if (s.mode === "Example" || s.mode === "Offline") return [];
      const wire = m.payload as Wire;
      if (!wire || wire.source !== "__pavlus_agent__") return [];
      if ("apps" in wire) {
        if (
          !Array.isArray(wire.apps) ||
          !wire.apps.length ||
          !Array.isArray(wire.replay) ||
          !wire.history ||
          !wire.redo ||
          !wire.state
        )
          return [];
      } else if (
        !Array.isArray(wire.batch) ||
        !wire.batch.some((e) => s.records.some((a) => a.info.id === e.appId))
      )
        return [];
      return commit(s, ingestWire(s, wire));
    }
    case "disconnect":
      return s.mode === "Live"
        ? set({ mode: "Disconnected", playing: false })
        : [];
    case "reset":
      return s.mode === "Live" || s.mode === "Disconnected"
        ? commit(s, initial(s.horizontal))
        : [];
    case "rescan":
      return commit(s, { ...initial(s.horizontal), mask: s.mask }, [
        bridge("hello"),
      ]);
    case "demo":
      return [io("demo")];
    case "open":
      return [io("open")];
    case "example":
    case "imported":
      return commit(
        s,
        start(
          s,
          m.payload as Recording,
          m.id === "example" ? "Example" : "Offline",
        ),
        [camera("fit")],
      );
    case "exportDialog":
      return set({ exporting: true, playing: false });
    case "mask":
      return set({ mask: value });
    case "download":
      return r
        ? set({ exporting: false }, io("save", { record: r, keys: s.mask }))
        : [];
    case "notice":
      return set(
        { notice: value },
        time.setTimeout("notice", 4500, "hideNotice"),
      );
    case "hideNotice":
      return set({ notice: "" });
    case "dismiss":
      return set({ exporting: false, notice: "", solo: false, drawer: null });
    case "copy": {
      const vm = present(s);
      return [
        io(
          "copy",
          stringify(
            [...vm.boxes, ...vm.centerBoxes].find((box) => box.key === value)
              ?.data,
            true,
          ),
        ),
      ];
    }
    case "tab":
      return set({
        tab: value,
        drawer: value === "flow" ? null : "left",
        left: true,
        right: true,
        query: "",
        plugin: "",
        selected: null,
        component: "",
        expanded: [],
        why: false,
        playing: false,
        solo: false,
        limit: 200,
      });
    case "selectApp":
      return set(
        {
          id: value,
          cursor: Math.max(0, timeline({ ...s, id: value }).length - 1),
          expanded: [],
          component: "",
          plugin: "",
          query: "",
          selected: null,
          playing: false,
          why: false,
          folded: [],
          collapsed: [],
          change: null,
          follow: true,
        },
        camera("fit"),
      );
    case "appView":
      return set({ appView: value });
    case "left":
      return set({
        left: !s.left,
        drawer: s.drawer === "left" ? null : "left",
      });
    case "right":
      return set({
        right: !s.right,
        drawer: s.drawer === "right" ? null : "right",
      });
    case "zoomIn":
    case "zoomOut":
    case "fit":
      return [camera(m.id)];
    case "orientation":
      return set({ horizontal: !!m.payload });
    case "zoomed":
      return s.zoom === Number(value) ? [] : set({ zoom: Number(value) });
    case "fullscreen":
      return set({ solo: !s.solo }, camera("fullscreen", !s.solo));
    case "exitFull":
      return s.solo ? set({ solo: false }) : [];
    case "foldNode":
      return set({ folded: toggle(s.folded, value) });
    case "toggle":
      return set({ collapsed: toggle(s.collapsed, value) });
    case "node":
      return set({
        drawer: "right",
        selected: s.selected === value ? null : value,
        playing: false,
        follow: false,
        why: false,
        expanded: [],
        right: true,
      });
    case "details":
    case "why":
      return set({ why: m.id === "why", playing: false, follow: false });
    case "search":
      return set({ query: value, limit: 200 });
    case "pluginFilter":
      return set({ plugin: value });
    case "pick":
      return set({
        component: value,
        drawer: s.tab === "application" ? null : s.drawer,
        expanded: [],
      });
    case "expand":
      return set({ expanded: toggle(s.expanded, value) });
    case "more":
      return set({ limit: s.limit + 200 });
    case "choose":
    case "jump":
      return jump(value);
    case "undo":
    case "redo": {
      if (!r) return [];
      if (s.mode === "Live") return [bridge(m.id, id, 1)];
      const index =
        (s.change ?? r.history.length - 1) + (m.id === "undo" ? -1 : 1);
      return index >= 0 && index < r.history.length
        ? set({ change: index, expanded: [] })
        : [];
    }
    case "trace": {
      const key =
        s.tab === "console" ? all[s.cursor]?.key : present(s).selectedLink;
      const frame =
        s.tab === "application"
          ? all.findLast((f) => f.path === s.component)?.key
          : key;
      const next = frame ? navigate(s, frame) : s;
      return commit(s, {
        ...next,
        tab: "flow",
        drawer: null,
        component: "",
        selected: s.tab === "application" ? s.component : null,
        folded: [],
        query: "",
        plugin: "",
        left: true,
        right: true,
      });
    }
    case "follow":
      return set({
        ...follow(s, last),
        playing: false,
        follow: true,
        drawer: null,
      });
    case "clear":
      return set({
        records: s.records.map((a) =>
          a === r ? { ...a, steps: [], io: {}, dropped: 0 } : a,
        ),
        cursor: 0,
        selected: null,
        playing: false,
        follow: true,
        why: false,
      });
    case "play":
      return !all.length
        ? []
        : s.playing
          ? set({ playing: false })
          : go(s.cursor === last ? 0 : s.cursor, true);
    case "tick":
      return s.playing ? go(s.cursor + 1, s.cursor + 1 < last) : [];
    case "next":
      return go(s.cursor + 1);
    case "prev":
      return go(s.cursor - 1);
    case "seek":
      return go(Number(value));
    case "speed":
      return set({ speed: Number(value) });
    default:
      return [];
  }
}
