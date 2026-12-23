import { generateTest, testDraft } from "./generate.ts";
import type { Effect, Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { svgEffector as svg } from "@pavlus/client/plugins/svg";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import {
  initial,
  playgroundTarget,
  current,
  navigate,
  timeline,
  toggle,
  start,
  ingestWire,
  type State,
} from "./model.ts";
import { type Wire, type Recording, stringify } from "./recording.ts";
import { causeIndex, messageKey } from "./recording.ts";
import { writeHistory, type WriteTarget } from "./writes.ts";
import { causality, flowLine, isolate, selectedCause } from "./causality.ts";
import { graph } from "./graph.ts";
import { present } from "./present.ts";
import view from "./panel.pavlus";

export const diagram = (s: State) =>
  s.tab === "causality"
    ? causality(
        current(s),
        selectedCause(timeline(s)[s.cursor], s.input),
        s.perspective,
        s.isolated,
      )
    : graph(
        current(s),
        timeline(s)[s.cursor],
        s.selected,
        s.folded,
        s.horizontal,
        s.pluginOffsets,
      );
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
  input: false,
  inspection: undefined,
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
  if (prev.picking && (!s.picking || s.tab !== prev.tab || prev.id !== s.id))
    effects.push(bridge("cancelInspect", prev.id));
  const changed =
    prev.input !== s.input ||
    prev.isolated !== s.isolated ||
    prev.perspective !== s.perspective ||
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
  if (s.tab === "causality" && changed) {
    effects.push(svg.update("#diagram", diagram(s)));
    const newView =
      prev.tab !== s.tab ||
      prev.perspective !== s.perspective ||
      prev.id !== s.id;
    // Changing the highlighted line must never reset the user's viewport.
    if (newView) effects.push(camera("focus", "reset"));
    else if (prev.isolated === s.isolated) {
      const sameLayout =
        !!s.isolated ||
        (s.perspective === "all" && current(prev) === current(s));
      if (!sameLayout || prev.cursor !== s.cursor || prev.input !== s.input)
        effects.push(camera("focus", sameLayout ? "reveal" : undefined));
    }
  }
  if (s.tab === "flow" && (changed || playback || reflow)) {
    effects.push(
      svg.update("#diagram", diagram(s)),
      reflow || prev.tab === "causality"
        ? camera("reflow")
        : camera("move", duration(s)),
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
    m.id === "node" || m.id === "foldNode" || m.id === "causeNode"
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
      if ("inspection" in wire && wire.inspection) {
        if (wire.inspection.appId !== s.id || !s.picking) return [];
        const info = wire.inspection.result;
        if (!info || !Array.isArray(info.listeners))
          return set({ picking: false }, io("noElement"));
        const destination = info.updatedBy ?? info.createdBy;
        const next = destination ? navigate(s, destination) : s;
        return commit(s, {
          ...next,
          picking: false,
          inspection: info,
          drawer: "right",
          right: true,
          why: false,
          follow: false,
          playing: false,
        });
      }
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
      const next = ingestWire(s, wire);
      return commit(
        s,
        next,
        s.isolated && !next.isolated
          ? [time.setTimeout("notice", 4500, "hideNotice")]
          : [],
      );
    }
    case "disconnect":
      return s.mode === "Live"
        ? set({ mode: "Disconnected", playing: false, picking: false })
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
    case "generateTest":
    case "downloadTest": {
      if (!r || !s.isolated) return [];
      try {
        if (m.id === "generateTest")
          return set({ testDraft: testDraft(r, s.isolated), playing: false });
        if (!s.testDraft) return [];
        const file = generateTest(r, s.testDraft, s.mask);
        return set({ testDraft: undefined }, io("saveTest", file));
      } catch (error) {
        return panel({ id: "notice", payload: (error as Error).message }, s);
      }
    }
    case "testModule":
    case "testSymbol":
    case "testKind": {
      const field =
        m.id === "testModule"
          ? "module"
          : m.id === "testSymbol"
            ? "symbol"
            : "kind";
      return s.testDraft
        ? set({ testDraft: { ...s.testDraft, [field]: value } })
        : [];
    }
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
      if (
        s.isolated &&
        !s.testDraft &&
        !s.exporting &&
        !s.solo &&
        !s.notice &&
        !s.picking
      )
        return panel({ id: "exitIsolation" }, s);
      return set({
        exporting: false,
        testDraft: undefined,
        notice: "",
        solo: false,
        drawer: null,
        picking: false,
      });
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
    case "playground": {
      const target = playgroundTarget(s, all[s.cursor]);
      if (!target || !id) return [];
      return set(
        { playing: false, follow: false },
        { ...bridge("playground", id, target.seq), path: target.path },
      );
    }
    case "inspect":
      if (s.mode !== "Live" || !id) return [];
      return s.picking
        ? set({ picking: false })
        : set(
            {
              picking: true,
              isolated: undefined,
              inspection: undefined,
              playing: false,
              follow: false,
            },
            bridge("inspect", id),
          );
    case "causeNode":
    case "linkNode": {
      const index = r && causeIndex(r);
      const node = index?.nodes.get(value);
      if (!index || !node) return [];
      const next = navigate(s, node.effect?.uid ?? messageKey(node.step));
      // A faded card is a shortcut to its own line. Inspecting a highlighted
      // card leaves the current continuation intact.
      const isolated =
        s.isolated && !flowLine(index, s.isolated).nodes.has(value)
          ? { viewKey: s.isolated.viewKey, ...isolate(index, value) }
          : s.isolated;
      return commit(s, {
        ...next,
        isolated,
        tab: "causality",
        input: node.kind === "Input",
        drawer: "right",
        right: s.isolated ? s.right : true,
        component: "",
        inspection: undefined,
      });
    }
    case "continueFlow": {
      if (!r || !s.isolated) return [];
      const index = causeIndex(r);
      const fork = selectedCause(all[s.cursor], s.input);
      if (!index.children.get(fork)?.includes(value)) return [];
      // Keep the fork selected so another branch is one choice away.
      return set({
        isolated: { viewKey: s.isolated.viewKey, ...isolate(index, value) },
        expanded: [],
      });
    }
    case "traceWrite":
    case "isolate": {
      const field =
        m.id === "traceWrite" ? (m.payload as WriteTarget) : undefined;
      const target =
        field?.uid ?? (value || selectedCause(all[s.cursor], s.input));
      const index = r && causeIndex(r);
      const node = index?.nodes.get(target);
      if (!r || !index || !node) return [];
      if (field && !writeHistory(r, field.path).some((w) => w.uid === target))
        return [];
      const next = navigate(s, node.effect?.uid ?? messageKey(node.step));
      // The writer can belong to a different interaction, outside Causes.
      const perspective =
        !field && s.tab === "causality" ? s.perspective : "all";
      const isolated = isolate(index, target);
      if (field) isolated.field = field.path;
      if (perspective !== "all")
        isolated.viewKey = selectedCause(all[s.cursor], s.input);
      return commit(
        s,
        {
          ...next,
          input: node.kind === "Input",
          isolated,
          tab: "causality",
          perspective,
          component: "",
          plugin: "",
          query: s.tab === "causality" ? s.query : "",
          picking: false,
          drawer: null,
          right: !!field || s.tab !== "causality" || s.right,
        },
        field ? [camera("focus", "reveal"), io("showWriter")] : [],
      );
    }
    case "exitIsolation": {
      const key = s.isolated?.viewKey;
      const node = key && r && causeIndex(r).nodes.get(key);
      const next = node
        ? navigate(s, node.effect?.uid ?? messageKey(node.step))
        : s;
      return commit(s, {
        ...next,
        input: node ? node.kind === "Input" : s.input,
        isolated: undefined,
        drawer: null,
      });
    }
    case "toggleIsolation":
      return panel({ id: s.isolated ? "exitIsolation" : "isolate" }, s);
    case "perspective":
      return set({
        isolated: undefined,
        perspective:
          value === "why" ? "why" : value === "next" ? "next" : "all",
      });
    case "openGraph":
      return panel({ id: "tab", payload: "causality" }, s);
    case "tab":
      return set({
        tab: value,
        isolated: undefined,
        drawer: value === "flow" || value === "causality" ? null : "left",
        input: false,
        picking: false,
        inspection: undefined,
        perspective: "all",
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
          isolated: undefined,
          input: false,
          picking: false,
          inspection: undefined,
          cursor: Math.max(0, timeline({ ...s, id: value }).length - 1),
          expanded: [],
          component: "",
          plugin: "",
          query: "",
          selected: null,
          playing: false,
          why: false,
          pluginOffsets: {},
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
    case "movePlugin": {
      if (s.tab !== "flow") return [];
      const { key, x, y } = m.payload as { key: string; x: number; y: number };
      const pluginOffsets = { ...s.pluginOffsets, [key]: { x, y } };
      return [
        store.set("pluginOffsets", pluginOffsets),
        svg.update("#diagram", diagram({ ...s, pluginOffsets })),
      ];
    }
    case "fit":
      if (s.tab === "flow" && Object.keys(s.pluginOffsets).length)
        return [
          store.set("pluginOffsets", {}),
          svg.update("#diagram", diagram({ ...s, pluginOffsets: {} })),
          camera("fit"),
        ];
      return [camera("fit")];
    case "zoomIn":
    case "zoomOut":
      return [camera(m.id)];
    case "orientation":
      return set({ horizontal: !!m.payload, pluginOffsets: {} });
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
      if (typeof m.payload === "object" && m.payload)
        return panel({ id: "traceWrite", payload: m.payload }, s);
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
        s.tab === "console" || s.tab === "causality"
          ? all[s.cursor]?.key
          : present(s).selectedLink;
      const frame =
        s.tab === "application"
          ? all.findLast((f) => f.path === s.component)?.key
          : key;
      const next = frame ? navigate(s, frame) : s;
      return commit(s, {
        ...next,
        tab: "flow",
        isolated: undefined,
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
        isolated: undefined,
        perspective: s.isolated ? "all" : s.perspective,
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
        isolated: undefined,
        input: false,
        picking: false,
        inspection: undefined,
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
