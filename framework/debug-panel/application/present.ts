import { current, playgroundTarget, timeline, type State } from "./model.ts";
import {
  ancestors,
  causeIndex,
  eventKey,
  messageKey as first,
  clip,
  line,
  matchesPath,
  sliceOf,
  stringify,
  type Recording,
  type CauseIndex,
  type Frame,
  type Step,
} from "./recording.ts";
import { display, pluginName } from "./graph.ts";
import { flowLine, selectedCause } from "./causality.ts";
import {
  writerAt,
  writeHistory,
  writeLabel,
  type WriteTarget,
} from "./writes.ts";

const time = (n: number) =>
  Math.abs(n) <= 8.64e15 ? new Date(n).toISOString().slice(11, 23) : "–";
const icon = (name: string) => "ico " + name;
const fieldName = (path: string[]) =>
  path
    .map((key, i) =>
      /^[$a-zA-Z_][$a-zA-Z_0-9]*$/.test(key)
        ? (i ? "." : "") + key
        : "[" + (/^(0|[1-9]\d*)$/.test(key) ? key : JSON.stringify(key)) + "]",
    )
    .join("") || "State root";
const tabs = [
  ["flow", "Flow"],
  ["causality", "Causality"],
  ["console", "Console"],
  ["store", "Store"],
  ["travel", "Time travel"],
  ["application", "Application"],
];
const views = [
  ["info", "Info"],
  ["io", "I/O"],
  ["messages", "Messages"],
  ["effects", "Effects"],
  ["timeline", "Timeline"],
];
const indent = (n: number) =>
  "padding-left:" + Math.min(180, n * 14 + 4) + "px";
type Row = {
  key: string;
  title: string;
  meta: string;
  timestamp?: string;
  icon: string;
  full: string;
  isolateLabel: string;
  active: boolean;
  badge: string;
  pending: boolean;
  fx: boolean;
};
const makeRow = (
  key: string,
  name: string,
  meta: string,
  glyph: string,
  active: boolean,
  badge = "",
  pending = false,
  fx = false,
): Row => ({
  key,
  title: name,
  meta,
  icon: icon(glyph),
  full: name,
  isolateLabel: "Isolate " + name,
  active,
  badge,
  pending,
  fx,
});

const ms = (n?: number) =>
  n === undefined ? "" : Math.round(n * 10) / 10 + " ms";

function stateSource(
  r: Recording,
  base?: string[],
  step?: Step,
  when?: "before" | "after",
) {
  const resolve = base && writerAt(r, step, when);
  if (!resolve || !base) return;
  return (relative: string[]) => {
    const path = base.concat(relative);
    const write = resolve(path);
    if (!write) return;
    const label = writeLabel(write.step);
    return {
      target: { uid: write.uid, path },
      label,
      hint: "Trace " + fieldName(path) + " to " + label,
    };
  };
}

function historyView(r: Recording, path: string[], uid: string) {
  const writes = writeHistory(r, path);
  const at = writes.findIndex((w) => w.uid === uid);
  if (at < 0) return;
  const { step, change } = writes[at];
  const target = (i: number) => writes[i] && { uid: writes[i].uid, path };
  return {
    name: fieldName(path),
    position: at + 1 + " / " + writes.length,
    label: writeLabel(step),
    detail:
      change.path.length === path.length
        ? change.before + " → " + change.after
        : "Changed " + fieldName(change.path),
    previous: target(at - 1),
    next: target(at + 1),
    first: at === 0,
    last: at === writes.length - 1,
  };
}

function box(
  key: string,
  title: string,
  data: unknown,
  glyph: string,
  s: State,
  depth = 2,
  source?: ReturnType<typeof stateSource>,
) {
  type Line = {
    path: string;
    action: string | WriteTarget;
    hint: string;
    writer: string;
    indent: string;
    plain: boolean;
    name: string;
    value: string;
    kind: string;
    arrow: string;
  };
  const lines: Line[] = [];
  function render(
    v: any,
    name: string,
    d: number,
    path: string,
    keys: string[],
  ) {
    if (lines.length >= 800) return;
    const obj = !!v && typeof v === "object";
    const entries = obj ? Object.entries(v) : [];
    const more = entries.length > 0;
    const open = more && d < depth !== s.expanded.includes(path);
    const arr = Array.isArray(v);
    const summary = arr
      ? "[" + entries.length + "]"
      : "{" + entries.length + "}";
    const raw = obj ? summary : stringify(v);
    const expandable = more || raw.length > 200;
    const origin = !expandable ? source?.(keys) : undefined;
    lines.push({
      path,
      action: origin?.target ?? path,
      hint: origin?.hint ?? "",
      writer: origin?.label ?? "",
      indent: indent(d),
      plain: !expandable && !origin,
      name: name ? name + ": " : "",
      arrow: more ? (open ? "▾" : "▸") : "",
      kind: obj ? "object" : typeof v,
      value: s.expanded.includes(path) ? raw : clip(raw, 200),
    });
    if (open)
      for (const [k, val] of entries) {
        if (lines.length >= 800) break;
        render(
          val,
          k,
          d + 1,
          path + "/" + JSON.stringify(k),
          source ? [...keys, k] : keys,
        );
      }
  }
  render(data, "", 0, key, []);
  if (lines.length >= 800)
    lines.push({
      ...lines[0],
      path: key + "/end",
      action: key + "/end",
      writer: "",
      hint: "",
      value: "Preview capped at 800 lines. Copy JSON for the full value.",
      name: "",
      arrow: "",
    });
  return { key, title, data, icon: icon(glyph), lines };
}
function ioOf(r: Recording, p: string) {
  const io = {
    input: new Map<string, number>(),
    output: new Map<string, number>(),
  };
  for (const step of r.steps)
    for (const v of step.visits ?? []) {
      if (
        v.path !== p &&
        !(
          r.info.eachGroups?.includes(p) &&
          matchesPath(v.path, p) &&
          v.path.split(".").length === p.split(".").length + 1
        )
      )
        continue;
      if (v.kind === "in")
        io.input.set(v.message.id, (io.input.get(v.message.id) ?? 0) + 1);
      else
        for (const e of v.effects)
          io.output.set(line(e), (io.output.get(line(e)) ?? 0) + 1);
    }
  const cached = r.io?.[p];
  return {
    input: io.input.size ? Object.fromEntries(io.input) : (cached?.input ?? []),
    output: io.output.size
      ? Object.fromEntries(io.output)
      : (cached?.output ?? []),
  };
}

function branchChoices(
  index: CauseIndex,
  visible: CauseIndex["nodes"],
  key: string,
) {
  const keys = index.children.get(key) ?? [];
  if (!keys.length || (keys.length === 1 && visible.has(keys[0]))) return [];
  const nodes = keys.map((k) => index.nodes.get(k)!);
  const disambiguate = new Set(nodes.map((n) => n.title)).size < nodes.length;
  return nodes.map((node, i) => {
    const detail = node.effect
      ? disambiguate && (node.effect.scope || node.effect.summary)
      : "#" +
        node.step.seq +
        (node.kind === "Input" ? " " + node.step.message.id : "");
    return {
      key: node.key,
      selected: visible.has(node.key),
      label:
        i + 1 + " · " + node.title + (detail ? " · " + clip(detail, 60) : ""),
    };
  });
}

export function present(s: State) {
  const r = current(s);
  const all = timeline(s),
    f = all[s.cursor],
    step = f?.step;
  const fx = f?.index === undefined ? undefined : step?.effects[f.index];
  const causal = s.tab === "causality";
  const index = causal && s.isolated && r ? causeIndex(r) : undefined;
  const isolated =
    index && s.isolated ? flowLine(index, s.isolated).nodes : undefined;
  const anchor = s.isolated && isolated?.get(s.isolated.anchor);
  const continuations =
    index && isolated
      ? branchChoices(index, isolated, selectedCause(f, s.input))
      : [];
  const hasFork = continuations.length > 0;
  const flow = s.tab === "flow",
    application = s.tab === "application",
    consolePage = s.tab === "console",
    storePage = s.tab === "store" || s.tab === "travel";
  const p = s.component;
  const keys = r?.info.compKeys ?? {};
  function nearestKey(path: string): string {
    while (path) {
      if (Object.hasOwn(keys, path)) return keys[path];
      path = path.split(".").slice(0, -1).join(".");
    }
    return "";
  }
  const stateKey = nearestKey(p);
  const rows: Row[] = [],
    links: Row[] = [];
  const steps = r?.steps ?? [];
  const actions = r?.info.fullstack
    ? steps
        .filter((st) => st.message.origin === "action")
        .slice(-60)
        .reverse()
        .map((st) => ({
          key: first(st),
          label: [st.message.id, st.note, "#" + st.seq]
            .filter(Boolean)
            .join(" · "),
          selected: step === st,
        }))
    : [];
  const history = r?.history ?? [],
    future = r?.future ?? [];
  const target = s.change ?? history.length - 1;
  const historyRows = [...history, ...future];
  const past = historyRows[target];
  const selectedLink = past?.seq
    ? steps.find((st) => st.seq === past.seq)
    : undefined;
  const preview = s.mode !== "Live" && s.change !== null;
  const snapshot = preview ? selectedLink?.after : r?.state;
  const q = isolated ? "" : s.query.trim().toLowerCase();
  const accepts = (...args: unknown[]) =>
    !q || args.join(" ").toLowerCase().includes(q);
  const visible = (st: Step) =>
    !p || st.comps?.some((key) => matchesPath(key, p));
  if (!storePage) {
    for (const st of steps) {
      if (isolated && !isolated.has(first(st))) continue;
      if (!visible(st)) continue;
      const matched = accepts(
        st.message.id,
        st.from,
        st.runtime,
        st.note,
        st.runtime && q
          ? st.effects.map((e) => line(e) + " " + e.summary).join(" ")
          : "",
        st.input?.type,
        st.input?.label,
        q ? stringify(st.message.payload) : "",
      );
      const isCurrent = step?.seq === st.seq;
      const sender = st.from || "page";
      const row = makeRow(
        first(st),
        st.message.id,
        st.runtime
          ? [
              st.runtime,
              st.input?.type ||
                st.note ||
                st.effects[0]?.summary ||
                time(st.time),
            ].join(" · ")
          : pluginName(sender) +
              (st.input ? "." + st.input.type : "") +
              "  ·  " +
              time(st.time),
        sender === "http" ? "http" : sender === "store" ? "store" : "message",
        !!isCurrent && (!consolePage || !fx),
        isolated ? "#" + st.seq : String(st.effects.length),
      );
      row.timestamp = time(st.time);
      if (matched && (!s.plugin || s.plugin === sender)) rows.push(row);
      if (application && s.appView === "messages") links.push(row);
      if (consolePage || (application && s.appView === "effects"))
        for (const e of st.effects) {
          if (p && e.scope && !matchesPath(e.scope, p)) continue;
          if (s.plugin && s.plugin !== e.plugin) continue;
          if (!matched && !accepts(line(e), e.summary)) continue;
          const item = makeRow(
            e.uid,
            line(e),
            clip([st.runtime, e.summary].filter(Boolean).join(" · "), 65),
            "corner",
            fx?.uid === e.uid,
            ms(e.wait ?? e.dur),
            false,
            true,
          );
          if (consolePage) rows.push(item);
          else links.push(item);
        }
    }
  }
  if (storePage || (application && s.appView === "timeline")) {
    historyRows.forEach((h, i) => {
      if (
        h &&
        stateKey &&
        !matchesPath(h.path, stateKey) &&
        !matchesPath(stateKey, h.path)
      )
        return;
      const row = makeRow(
        "h" + i,
        h?.path || (h ? "State root" : "Redo"),
        h ? h.type + " · " + time(h.time) : "Restore change",
        "dot",
        i === target,
        i === history.length - 1 ? "Now" : "",
        i >= history.length,
      );
      if (h) row.timestamp = time(h.time);
      if (storePage) rows.push(row);
      else links.push(row);
    });
  }
  const components = r
    ? ["", ...r.info.components].map((path) => {
        const title = path ? display(r, path) : r.info.name;
        const leaf = !r.info.components.some(
          (v) => v !== path && matchesPath(v, path),
        );
        const open = !s.collapsed.includes(path);
        return {
          path,
          title: title + (r.info.cycles?.[path] !== undefined ? " ↻" : ""),
          active: path === p,
          indent: indent(path ? path.split(".").length : 0),
          leaf,
          open,
          closed: !open,
        };
      })
    : [];
  const tree = components.filter(
    (n) => !s.collapsed.some((k) => k !== n.path && matchesPath(n.path, k)),
  );
  const centerBoxes: ReturnType<typeof box>[] = [],
    boxes: ReturnType<typeof box>[] = [];
  const add = (
    name: string,
    value: unknown,
    glyph: string,
    depth = 2,
    source?: ReturnType<typeof stateSource>,
  ) =>
    boxes.push(box("r" + boxes.length, name, value, glyph, s, depth, source));
  const center = (
    name: string,
    value: unknown,
    depth = 4,
    source?: ReturnType<typeof stateSource>,
  ) =>
    centerBoxes.push(
      box("c" + centerBoxes.length, name, value, "store", s, depth, source),
    );
  const path = s.selected ?? f?.path ?? "";
  const isPlugin = path.startsWith("@");
  const serverPlugin = path.startsWith("@server:");
  const sameRuntime =
    !isPlugin || serverPlugin === (step?.runtime === "Node.js");
  const plugin = isPlugin
    ? path.slice(serverPlugin ? 8 : 1)
    : s.selected === null
      ? fx?.plugin
      : undefined;
  const selEffect = isPlugin
    ? sameRuntime
      ? step?.effects.find((e) => e.plugin === plugin)
      : undefined
    : plugin
      ? fx
      : undefined;
  const name = r ? display(r, path) : "";
  let kind: string = plugin
    ? "Plugin"
    : s.selected !== null
      ? "Component"
      : (f?.phase ?? "Component");
  if (serverPlugin) kind = "Backend plugin";
  let title = plugin ? pluginName(plugin) : name;
  let subtitle = plugin
    ? (selEffect?.type ?? "Available plugin")
    : path || "Application";
  const chain = step && r ? ancestors(r, step) : [];
  // A parent may send two different messages to the same child in one turn.
  const visits = step?.visits ?? [];
  const selected = f?.visit?.path === path ? visits.indexOf(f.visit) : -1;
  const inEvent = (
    selected < 0 ? visits : visits.slice(0, selected + 1).reverse()
  ).find((v) => v.kind === "in" && v.path === path);
  const outEvent = visits
    .slice(Math.max(selected, 0))
    .find((v) => v.kind === "out" && v.path === path);
  const input = inEvent?.kind === "in" ? inEvent : undefined;
  const output = outEvent?.kind === "out" ? outEvent.effects : undefined;
  const inspection = causal ? s.inspection : undefined;
  const showState =
    !inspection && !application && !storePage && !(causal && s.input);
  const reads = showState && !plugin && input?.reads;
  const readSource = r && reads ? stateSource(r, reads.base, step) : undefined;
  const writer =
    r && s.isolated?.field && s.isolated.anchor === fx?.uid
      ? historyView(r, s.isolated.field, fx.uid)
      : undefined;
  const changes = showState
    ? (step?.effects ?? []).flatMap((effect, index) => {
        if (
          !effect.changes ||
          (isolated && !isolated.has(effect.uid)) ||
          (plugin
            ? isPlugin
              ? !sameRuntime || effect.plugin !== plugin
              : effect !== fx
            : !matchesPath(effect.scope ?? "", path))
        )
          return [];
        const { rows, limited } = effect.changes;
        return [
          {
            uid: effect.uid,
            label: index + 1 + " · " + line(effect),
            link: !plugin || isPlugin,
            unchanged: !rows.length && !limited,
            limited: !!limited,
            fields: rows.map((row, key) => ({
              ...row,
              key,
              target: { uid: effect.uid, path: row.path },
              name: fieldName(row.path),
              same: row.before === row.after && row.after !== "[redacted]",
            })),
          },
        ];
      })
    : [];
  const details = s.why && !application && !storePage && !inspection;
  const relations: { key: string; label: string; target: string }[] = [];
  const related = (label: string, key?: string) => {
    if (!key || !r) return;
    const dest = causeIndex(r).nodes.get(key);
    if (dest && isolated && !isolated.has(key)) return;
    relations.push({
      key: dest ? key : "",
      label,
      target: dest
        ? dest.title + " · " + (dest.step.runtime ?? dest.step.message.id)
        : "Outside recording",
    });
  };
  const entry = chain.at(-1)?.step ?? step;
  const source = entry?.input;
  const origin = entry?.cause
    ? "Earlier cause outside recording"
    : source
      ? [source.plugin + "." + source.type, source.label]
          .filter(Boolean)
          .join(" · ")
      : "Start of observed chain";
  let pageTitle = step?.message.id ?? "Message";
  if (r) {
    if (inspection) {
      title = inspection.label;
      kind = "Element";
      subtitle = "Selected on the inspected page";
      related("Created by", inspection.createdBy);
      related("Updated by", inspection.updatedBy);
      for (const l of inspection.listeners)
        related(l.type + " → " + l.message, l.registeredBy);
      add(
        "Event handlers",
        inspection.listeners.map((l) => ({ type: l.type, message: l.message })),
        "input",
        3,
      );
    } else if (storePage) {
      pageTitle = s.tab === "store" ? "Store snapshot" : "Time travel";
      title = past?.path || "State root";
      kind = target >= history.length ? "Redoable" : "Store change";
      subtitle =
        past?.msgId || (past ? "Direct store effect" : "No selected change");
      if (s.tab === "travel" && selectedLink) {
        const root = selectedLink.visits?.find(
          (v) => v.path === "" && v.kind === "in",
        );
        const key = stateKey || past?.path || "";
        if (root?.kind === "in")
          center(
            "Before · " + (key || "root"),
            sliceOf(root.state, key),
            4,
            stateSource(r, key ? key.split(".") : [], selectedLink),
          );
        center(
          "After · " + (key || "root"),
          sliceOf(selectedLink.after, key),
          4,
          stateSource(r, key ? key.split(".") : [], selectedLink, "after"),
        );
      } else
        center(
          stateKey || (preview ? "Recorded state" : "State"),
          preview && snapshot === undefined
            ? "This snapshot is outside the recording"
            : sliceOf(snapshot, stateKey),
          4,
          preview && !selectedLink
            ? undefined
            : stateSource(
                r,
                stateKey ? stateKey.split(".") : [],
                preview ? selectedLink : undefined,
                "after",
              ),
        );
      add("Selected change", past ?? "Select a change", "store", 3);
      if (past?.msgId) add("Message", past.msgId, "message");
    } else if (application) {
      pageTitle = display(r, p);
      kind = "Component";
      title = pageTitle;
      subtitle = p || "Application";
      center(
        "State · " + (stateKey || "root"),
        sliceOf(r.state, stateKey),
        4,
        stateSource(r, stateKey ? stateKey.split(".") : []),
      );
      if (s.appView === "io") {
        centerBoxes.length = 0;
        const calls = ioOf(r, p);
        center("Messages received", calls.input);
        center("Effects returned", calls.output);
      }
      add("Path", p || "root", "module");
      add("State key", stateKey || "root", "store");
      add("Plugins", r.info.plugins, "plugin");
      if (r.info.serverPlugins?.length)
        add("Backend plugins", r.info.serverPlugins, "plugin");
    } else {
      if (consolePage && step) {
        pageTitle = fx ? line(fx) : step.message.id;
        center(fx ? "Effect" : "Message", fx ?? step.message);
        if (!fx) center("Effects", step.effects);
      }
      if (causal && s.input && step?.input) {
        const input = step.input;
        kind = "Input";
        title = input.plugin + "." + input.type;
        subtitle = step.runtime || input.label || "External input";
        related("Registered by", input.registeredBy);
        related("Triggered by", step.cause);
        related("Dispatched", first(step));
        add("Source", { label: input.label, ...input.detail }, "context", 3);
        add("Message", step.message, "message", 3);
      } else if (plugin) {
        if (step?.runtime && selEffect)
          subtitle = step.runtime + " · " + selEffect.type;
        if (!selEffect && isPlugin) {
          const latest = steps.findLast(
            (item) =>
              (item.runtime === "Node.js") === serverPlugin &&
              item.effects.some((e) => e.plugin === plugin),
          );
          related(
            "Last effect",
            latest?.effects.findLast((e) => e.plugin === plugin)?.uid,
          );
          add(
            "Plugin",
            {
              name: plugin,
              runtime: serverPlugin ? "Node.js" : "Frontend",
              activity: latest ? "Idle at this step" : "No recorded effects",
            },
            "plugin",
          );
        }
        if (selEffect) {
          add("Effect", selEffect.detail, "plugin", 3);
          add(
            "Context",
            {
              ...(step?.runtime
                ? { runtime: step.runtime }
                : {
                    scope: selEffect.scope || "root",
                    duration: ms(selEffect.dur),
                  }),
              ...(selEffect.wait !== undefined && { wait: ms(selEffect.wait) }),
            },
            "context",
          );
          add(
            "Replies",
            steps
              .filter(
                (x) =>
                  x.cause === selEffect.uid &&
                  (!isolated || isolated.has(first(x))),
              )
              .map((x) => x.message),
            "output",
            3,
          );
        }
      } else {
        if (causal && step) {
          title = step.message.id;
          kind = step.direct ? "Direct" : "Message";
          subtitle = step.runtime || path || "Application";
          if (step.input) related("Triggered by", eventKey(step));
          else related("Triggered by", step.cause);
          for (const parent of step.causes ?? [])
            related("Also triggered by", parent);
          related("Registered by", step.input?.registeredBy);
        }
        add(
          "Input",
          input?.message ??
            (!step?.visits?.length ? step?.message : "No message in this step"),
          "input",
          3,
        );
        if (!r.info.fullstack)
          add(
            "Local state",
            input ? input.state : sliceOf(r.state, nearestKey(path)),
            "context",
            2,
            readSource,
          );
        const effects = isolated
          ? step?.effects
              .filter((e) => isolated.has(e.uid))
              .map((e) => ({ plugin: e.plugin, type: e.type, ...e.detail }))
          : (output ?? (!path ? step?.effects : []));
        add("Output", effects, "output", 3);
      }
      if (!isolated && step?.after !== undefined)
        add(
          "State after",
          step.after,
          "store",
          2,
          stateSource(r, [], step, "after"),
        );
    }
  }
  const last = Math.max(0, all.length - 1);

  return {
    ...s,
    flow,
    application,
    consolePage,
    storePage,
    causal,
    chart: flow || causal,
    notFlow: !flow && !causal,
    modes: [
      ["all", "Full graph"],
      ["why", "Causes"],
      ["next", "What next?"],
    ].map(([id, label]) => ({
      id,
      label,
      active: !isolated && s.perspective === id,
    })),
    testCall: [s.testDraft?.path, s.testDraft?.message]
      .filter(Boolean)
      .join("."),
    testComponent: s.testDraft?.kind === "class",
    testFunction: s.testDraft?.kind === "handler",
    isolation: !!isolated,
    canClear: !isolated,
    isolatedName: anchor?.title ?? "",
    hasFork,
    continuations,
    chooseInput: hasFork && !continuations.some((c) => c.selected),
    canIsolate: !isolated && !storePage && !application,
    hasStep: !!step,
    canPlayground: !!playgroundTarget(s, f),
    pickLabel: s.picking ? "Cancel" : "Pick element",
    relations: relations.map((link, index) => ({
      ...link,
      index,
      missing: !link.key,
    })),
    hasRelations: !!relations.length && !details,
    graphLink: !causal && !!step && (flow || consolePage),
    inputLink: entry?.input && entry ? eventKey(entry) : "",
    registration:
      source?.registeredBy && r && causeIndex(r).nodes.has(source.registeredBy)
        ? source.registeredBy
        : "",
    missingRegistration: !!(
      source?.registeredBy &&
      r &&
      !causeIndex(r).nodes.has(source.registeredBy)
    ),
    empty: !r,
    live: s.mode === "Live",
    canPick: s.mode === "Live" && !r?.info.fullstack,
    actions,
    hasActions: actions.length > 0,
    chooseAction: !actions.some((action) => action.selected),
    pausedLive: s.mode === "Live" && !s.follow && (flow || causal),
    showLeft: s.drawer === "left",
    showRight: s.drawer === "right",
    status: s.mode,
    hideLeft: !s.left,
    hideRight: !s.right,
    welcome:
      s.mode === "Connecting"
        ? "Waiting for a Pavlus app"
        : "No recording selected",
    guide:
      "const debug = createPavlusDebug({ app: root })\nconst plugins = { store, dom, debug: debug.plugin }\ndebug.watch(plugins)\ncreateApp({ app: root, plugins, onStep: debug.onStep })",
    tabs: tabs.map(([id, name]) => ({
      id,
      name,
      selected: id === s.tab,
      icon: icon(id),
    })),
    apps: s.records.map((a) => ({
      id: a.info.id,
      label: a.info.name === a.info.id ? a.info.name : a.info.id,
      selected: r === a,
    })),
    listTitle: consolePage ? "Console" : "Messages",
    treeCount: components.length,
    tree,
    components: components.map((c) => ({
      ...c,
      title: c.path || "All components",
    })),
    showFilter: !flow && !causal && components.length > 1,
    plugins: ["", "page", ...(r?.info.plugins ?? [])].map((id) => ({
      id,
      name: id ? pluginName(id) : "All plugins",
      selected: id === s.plugin,
    })),
    changes: history.length,
    count: rows.length,
    rows: isolated ? rows : rows.slice(-s.limit),
    more: !isolated && rows.length > s.limit,
    noRows: !rows.length,
    noMatches: storePage ? "No changes yet" : "No matching messages",
    dropped: r?.dropped ? `${r.dropped} earlier events omitted` : "",
    noUndo: s.mode === "Live" ? !history.length : target <= 0,
    noRedo: s.mode === "Live" ? !future.length : target >= history.length - 1,
    offline: s.mode !== "Live",
    phase: f?.phase ?? "Idle",
    returning: f?.phase === "Bubble" || f?.phase === "Plugin",
    action: f?.label || "Waiting for messages",
    counter: all.length ? `${s.cursor + 1} / ${all.length}` : "0 / 0",
    last,
    atStart: s.cursor === 0,
    atEnd: s.cursor === last,
    noSteps: !all.length,
    paused: !s.playing,
    playTitle: s.playing ? "Pause" : "Play",
    rates: [0.25, 0.5, 1, 1.5, 2, 4].map((rate) => ({
      name: rate + "×",
      rate,
      selected: rate === s.speed,
    })),
    progress: "--done:" + (100 * s.cursor) / (last || 1) + "%",
    zoom: s.zoom + "%",
    appViews: views.map(([id, label]) => ({
      id,
      label,
      active: s.appView === id,
    })),
    pageTitle,
    links,
    noLinks: !links.length,
    showLinks: application && !["info", "io"].includes(s.appView),
    timing:
      flow || consolePage || causal
        ? ms(selEffect?.wait ?? selEffect?.dur)
        : "",
    kind,
    title,
    subtitle,
    showReads: !!reads,
    writer,
    readFields: reads
      ? reads.rows.map((row, key) => ({
          key,
          ...readSource?.(row.path),
          name: fieldName(row.path),
          value: row.value,
        }))
      : [],
    noReads: !!reads && !reads.rows.length && !reads.limited,
    readsLimited: !!reads && !!reads.limited,
    showChanges: changes.length > 0,
    stateChanges: changes,
    boxes,
    centerBoxes,
    showWhy: !!step && !application && !storePage && !inspection,
    why: details,
    details: !details,
    chain: chain.map(({ step, effect, key }) => ({
      key,
      title: step.message.id,
      meta: effect
        ? line(effect) + " · " + (step.runtime || effect.scope || "root")
        : step.runtime || "Message",
    })),
    origin,
    canFollow: !!(
      application ||
      ((consolePage || causal) && step && !inspection) ||
      (storePage && selectedLink)
    ),
    selectedLink: selectedLink ? first(selectedLink) : undefined,
  };
}
