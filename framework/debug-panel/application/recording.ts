import type {
  AgentEvent,
  DebugAppInfo,
  DebugIO,
  DebugTimelineEntry,
  HelloMsg,
  BatchMsg,
  Visit,
} from "../agent/pavlus-debug-agent.ts";

export type Step = Extract<AgentEvent, { type: "step" }> & { after?: unknown };
export type Recording = {
  info: DebugAppInfo;
  steps: Step[];
  state?: unknown;
  history: DebugTimelineEntry[];
  future: (DebugTimelineEntry | null)[];
  io: Record<string, DebugIO>;
  dropped: number;
};
export type Wire = HelloMsg | BatchMsg;
export type Phase = "Capture" | "Bubble" | "Plugin";
export type Frame = {
  step: Step;
  phase: Phase;
  path: string;
  visit?: Visit;
  index?: number;
  label: string;
  key: string;
};
export const matchesPath = (path: string, root: string) =>
  !root || root === path || path.startsWith(root + ".");
export const MAX_STEPS = 1500;
export function stringify(v: unknown, pretty = false) {
  try {
    return JSON.stringify(v, null, pretty ? 2 : 0) ?? "undefined";
  } catch {
    return "(unserializable)";
  }
}
export const clip = (s: string, n = 35) =>
  s.length > n ? s.slice(0, n - 1) + "…" : s;
export function sliceOf(value: unknown, root: string) {
  let current: any = value;
  for (const key of root.split(".").filter(Boolean)) {
    if (current == null || !Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return current;
}
export function line(e: { plugin: string; type: string }) {
  return e.plugin + "." + e.type;
}
export function frames(r: Recording) {
  const all: Frame[] = [];
  for (const step of r.steps) {
    for (const [i, visit] of (step.visits ?? []).entries()) {
      if (visit.kind === "out" && !visit.effects.length) continue;
      const incoming = visit.kind === "in";
      all.push({
        step,
        path: visit.path,
        phase: incoming ? "Capture" : "Bubble",
        visit,
        label: incoming ? visit.message.id : visit.effects.map(line).join(", "),
        key: step.seq + "/v" + i,
      });
    }
    if (!step.visits?.length)
      all.push({
        step,
        path: step.comps?.at(-1) ?? "",
        phase: "Capture",
        label: step.message.id,
        key: step.seq + "/m",
      });
    step.effects.forEach((effect, index) =>
      all.push({
        step,
        index,
        phase: "Plugin",
        path: effect.scope ?? "",
        label: line(effect),
        key: effect.uid,
      }),
    );
  }
  return all;
}
export const messageKey = (step: Step) =>
  step.seq + (step.visits?.length ? "/v0" : "/m");
export const eventKey = (step: Step) => step.seq + "/input";
export type CauseNode = {
  key: string;
  kind: "Input" | "Message" | "Effect" | "Direct";
  title: string;
  step: Step;
  effect?: Step["effects"][number];
  parent?: string;
  parents?: string[];
  registration?: boolean;
};
export type CauseIndex = {
  nodes: Map<string, CauseNode>;
  children: Map<string, string[]>;
};
const indexes = new WeakMap<Recording, CauseIndex>();
function addStep(index: CauseIndex, step: Step, shared?: CauseIndex) {
  function put(node: CauseNode) {
    index.nodes.set(node.key, node);
    for (const parent of new Set([node.parent, ...(node.parents ?? [])])) {
      if (!parent) continue;
      const siblings = index.children.get(parent);
      if (!siblings) index.children.set(parent, [node.key]);
      else if (shared?.children.get(parent) === siblings)
        index.children.set(parent, [...siblings, node.key]);
      else siblings.push(node.key);
    }
  }
  const input = step.input;
  if (input)
    put({
      key: eventKey(step),
      kind: "Input",
      title: input.plugin + "." + input.type,
      step,
      parent: input.registeredBy ?? step.cause,
      registration: !!input.registeredBy,
    });
  const key = messageKey(step);
  put({
    key,
    kind: step.direct ? "Direct" : "Message",
    title: step.message.id,
    step,
    parent: input ? eventKey(step) : step.cause,
    parents: step.causes,
  });
  for (const effect of step.effects)
    put({
      key: effect.uid,
      kind: "Effect",
      title: line(effect),
      step,
      effect,
      parent: key,
    });
}
/** Index each immutable recording once. IDs resolve even for repeated, out-of-order replies. */
export function causeIndex(r: Recording): CauseIndex {
  let index = indexes.get(r);
  if (!index) {
    index = { nodes: new Map(), children: new Map() };
    for (const step of r.steps) addStep(index, step);
    indexes.set(r, index);
  }
  return index;
}
export function ancestors(r: Recording, step: Step) {
  const { nodes } = causeIndex(r);
  const chain = [];
  const seen = new Set<number>([step.seq]);
  while (step.cause) {
    const link = nodes.get(step.cause);
    if (!link || seen.has(link.step.seq)) break;
    chain.push(link);
    step = link.step;
    seen.add(step.seq);
  }
  return chain;
}

function append(
  record: Recording,
  events: AgentEvent[],
  replay = false,
): Recording {
  const r = { ...record, steps: [...record.steps] };
  const server = new Set(r.info.serverPlugins);
  const plugins = r.info.fullstack && new Set(r.info.plugins);
  for (const e of events) {
    if (e.appId !== record.info.id) continue;
    switch (e.type) {
      case "step":
        r.steps.push(e);
        if (e.runtime === "Node.js") {
          for (const id of e.serverPlugins ?? []) server.add(id);
          for (const effect of e.effects) server.add(effect.plugin);
        }
        if (plugins) for (const effect of e.effects) plugins.add(effect.plugin);
        break;
      case "wait": {
        const idx = r.steps.findLastIndex((s) =>
          s.effects.some((ef) => ef.uid === e.uid),
        );
        if (idx !== -1) {
          const s = r.steps[idx];
          r.steps[idx] = {
            ...s,
            effects: s.effects.map((ef) =>
              ef.uid === e.uid ? { ...ef, wait: e.ms } : ef,
            ),
          };
        }
        break;
      }
      case "state": {
        const last = r.steps.at(-1);
        if (last && e.seq === last.seq)
          r.steps[r.steps.length - 1] = { ...last, after: e.state };
        if (!replay) {
          r.state = e.truncated ? "(snapshot too large)" : e.state;
          if (e.stateEpoch !== undefined && e.stateEpoch !== r.info.stateEpoch)
            r.info = { ...r.info, stateEpoch: e.stateEpoch };
          if (e.components)
            r.info = {
              ...r.info,
              components: e.components,
              tags: e.tags,
              compKeys: e.compKeys,
              cycles: e.cycles,
              eachGroups: e.eachGroups,
            };
        }
        break;
      }
      case "history+":
        if (!replay) {
          r.history = [...r.history, ...e.entries].slice(-(e.length ?? 1000));
          r.future =
            e.redo === 0 || e.entries.some((h) => h.msgId !== null)
              ? []
              : r.future.slice(e.entries.length);
        }
        break;
      case "history-":
        if (!replay) {
          r.future = [...r.history.slice(e.length), ...r.future].slice(
            0,
            e.redo ?? 1000,
          );
          r.history = r.history.slice(0, e.length);
        }
        break;
    }
  }
  if (server.size !== (r.info.serverPlugins?.length ?? 0))
    r.info = { ...r.info, serverPlugins: [...server] };
  if (plugins && plugins.size !== r.info.plugins.length)
    r.info = { ...r.info, plugins: [...plugins] };
  if (r.steps.length > MAX_STEPS) {
    r.dropped += r.steps.length - MAX_STEPS;
    r.steps = r.steps.slice(-MAX_STEPS);
  }
  const previous = indexes.get(record);
  // Copy on write. State snapshots and timing updates can replace earlier
  // steps. Rebuild lazily after replacement or ring-buffer eviction.
  if (previous && record.steps.every((step, i) => r.steps[i] === step)) {
    if (r.steps.length === record.steps.length) indexes.set(r, previous);
    else {
      const next = {
        nodes: new Map(previous.nodes),
        children: new Map(previous.children),
      };
      for (let i = record.steps.length; i < r.steps.length; i++)
        addStep(next, r.steps[i], previous);
      indexes.set(r, next);
    }
  }
  return r;
}

export function ingest(records: Recording[], wire: Wire) {
  if ("apps" in wire) {
    const next = [...records];
    for (const info of wire.apps) {
      const r = append(
        {
          info,
          state: wire.state[info.id],
          steps: [],
          history: wire.history[info.id] ?? [],
          future: Array(
            Math.min(1000, Math.max(0, wire.redo[info.id] ?? 0)),
          ).fill(null),
          io: wire.io ?? {},
          dropped: wire.dropped || 0,
        },
        wire.replay,
        true,
      );
      const idx = next.findIndex((old) => old.info.id === info.id);
      if (idx >= 0) next[idx] = r;
      else next.push(r);
    }
    return next;
  }
  return records.map((r) => append(r, wire.batch));
}

export const maskKeys =
  "password, secret, token, access_token, refresh_token, authorization, cookie, set-cookie, apiKey";
const format = "pavlus-trace";
export function exportTrace(record: Recording, keys: string) {
  const fields = new Set(
    keys
      .toLowerCase()
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean),
  );
  const mask = (key: string) => fields.has(key.toLowerCase());
  const hidden = (path: string[]) =>
    path.some(mask) || path.join(".").split(/[.,]/).some(mask);
  // Mask application data separately so fields like "id" and "name" can
  // be hidden without damaging message routes, paths or effect identifiers.
  const redact = (value: unknown): unknown => {
    if (value instanceof Date) return value.toJSON();
    if (Array.isArray(value)) return value.map(redact);
    if (!value || typeof value !== "object") return value;
    const target = String((value as { path?: unknown }).path ?? "")
      .split(/[.,]/)
      .some(mask);
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        mask(k) || (target && k === "value") ? "[redacted]" : redact(v),
      ]),
    );
  };
  const message = (m: Step["message"]) => ({
    id: m.id,
    origin: m.origin,
    ctx: redact(m.ctx),
    payload: redact(m.payload),
    event: redact(m.event),
  });
  const entry = (h: DebugTimelineEntry | null) =>
    h && {
      ...h,
      value: h.path.split(/[.,]/).some(mask) ? "[redacted]" : redact(h.value),
    };
  const snapshot = {
    ...record,
    state: redact(record.state),
    io: {},
    history: record.history.map(entry),
    future: record.future.map(entry),
    steps: record.steps.map((s) => ({
      ...s,
      message: message(s.message),
      input: s.input && {
        ...s.input,
        detail: redact(s.input.detail),
        label: mask("label") ? "[redacted]" : s.input.label,
      },
      after: redact(s.after),
      visits: s.visits?.map((v) =>
        v.kind === "in"
          ? {
              ...v,
              state:
                v.reads?.base && hidden(v.reads.base)
                  ? "[redacted]"
                  : redact(v.state),
              message: message(v.message),
              reads: v.reads && {
                ...v.reads,
                rows: v.reads.rows.map((row) =>
                  hidden([...(v.reads?.base ?? []), ...row.path])
                    ? { ...row, value: "[redacted]" }
                    : row,
                ),
              },
            }
          : {
              ...v,
              effects: v.effects.map((e) => ({
                ...(redact(e) as object),
                plugin: e.plugin,
                type: e.type,
              })),
            },
      ),
      // Summaries can contain stringified copies of the original request.
      effects: s.effects.map((e) => ({
        ...e,
        changes: e.changes && {
          ...e.changes,
          rows: e.changes.rows.map((row) =>
            hidden(row.path)
              ? { ...row, before: "[redacted]", after: "[redacted]" }
              : row,
          ),
        },
        detail: redact(e.detail),
        summary: line(e),
      })),
    })),
  };
  return JSON.stringify({ format, version: 1, record: snapshot }, null, 2);
}
const invalid = "Invalid or unsupported Pavlus trace";
export function importTrace(text: string): Recording {
  if (text.length > 32 * 1024 * 1024) throw Error("Trace exceeds 32 MB");
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw Error(invalid);
  }
  const r: Recording = obj?.record;
  const strings = (a: unknown) =>
    Array.isArray(a) && a.every((x) => typeof x === "string");
  const epoch = (n: unknown) =>
    n === undefined ||
    (typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
  const observations = (o: unknown, fields: string[]) => {
    if (o === undefined) return true;
    const report = o as { rows: unknown[]; limited?: boolean };
    return (
      Array.isArray(report?.rows) &&
      report.rows.length <= 100 &&
      (report.limited === undefined || typeof report.limited === "boolean") &&
      report.rows.every((item) => {
        const row = item as Record<string, unknown>;
        return (
          strings(row?.path) &&
          (row.path as string[]).length <= 24 &&
          fields.every((k) => typeof row[k] === "string")
        );
      })
    );
  };
  const dict = (v: unknown) =>
    v === undefined ||
    (!!v &&
      typeof v === "object" &&
      Object.values(v).every((s) => typeof s === "string"));
  const effect = (e: any) =>
    typeof e?.plugin === "string" && typeof e?.type === "string";
  if (
    obj?.format !== format ||
    obj.version !== 1 ||
    typeof r?.info?.id !== "string" ||
    typeof r.info.name !== "string" ||
    (r.info.fullstack !== undefined && typeof r.info.fullstack !== "boolean") ||
    !epoch(r.info.stateEpoch) ||
    (r.info.eachGroups !== undefined && !strings(r.info.eachGroups)) ||
    (r.info.serverPlugins !== undefined && !strings(r.info.serverPlugins)) ||
    !strings(r.info.plugins) ||
    !strings(r.info.components) ||
    !dict(r.info.tags) ||
    !dict(r.info.compKeys) ||
    !dict(r.info.cycles) ||
    !Array.isArray(r.history) ||
    !Array.isArray(r.future) ||
    !Array.isArray(r.steps) ||
    r.steps.length > MAX_STEPS ||
    !r.history
      .concat(r.future.filter((t) => t !== null) as DebugTimelineEntry[])
      .every(
        (t) =>
          typeof t?.path === "string" &&
          typeof t.type === "string" &&
          (t.msgId == null || typeof t.msgId === "string") &&
          Number.isFinite(t.time),
      ) ||
    new Set(r.steps.map((s) => s?.seq)).size !== r.steps.length ||
    !r.steps.every(
      (s) =>
        s?.appId === r.info.id &&
        epoch(s.stateEpoch) &&
        (s.from === undefined || typeof s.from === "string") &&
        (s.note === undefined || typeof s.note === "string") &&
        (s.serverPlugins === undefined || strings(s.serverPlugins)) &&
        (s.runtime === undefined || typeof s.runtime === "string") &&
        (s.causes === undefined ||
          (strings(s.causes) && s.causes.length <= 1500)) &&
        (s.cause === undefined || typeof s.cause === "string") &&
        (s.input === undefined ||
          (typeof s.input?.plugin === "string" &&
            typeof s.input.type === "string" &&
            (s.input.label === undefined ||
              typeof s.input.label === "string") &&
            (s.input.registeredBy === undefined ||
              typeof s.input.registeredBy === "string"))) &&
        Number.isSafeInteger(s?.seq) &&
        Number.isFinite(s.time) &&
        typeof s.message?.id === "string" &&
        (!s.comps || strings(s.comps)) &&
        Array.isArray(s.effects) &&
        s.effects.every(
          (e) =>
            effect(e) &&
            typeof e.uid === "string" &&
            typeof e.summary === "string" &&
            observations(e.changes, ["before", "after"]) &&
            (e.scope === undefined || typeof e.scope === "string"),
        ) &&
        (s.visits === undefined ||
          (Array.isArray(s.visits) &&
            s.visits.every(
              (v) =>
                typeof v?.path === "string" &&
                (v.kind === "in"
                  ? typeof v.message?.id === "string" &&
                    (v.reads?.base === undefined || strings(v.reads.base)) &&
                    observations(v.reads, ["value"])
                  : v.kind === "out" &&
                    Array.isArray(v.effects) &&
                    v.effects.every(effect)),
            ))),
    )
  )
    throw Error(invalid);
  // Graph keys must be distinct and point backwards. Missing effects are
  // legitimate when the beginning of a recording has been evicted.
  const seen = new Set<string>();
  const allKeys = new Set(r.steps.flatMap((s) => s.effects.map((e) => e.uid)));
  for (const step of r.steps) {
    allKeys.add(messageKey(step));
    if (step.input) allKeys.add(eventKey(step));
  }
  for (const step of r.steps) {
    for (const parent of [
      step.cause,
      step.input?.registeredBy,
      ...(step.causes ?? []),
    ])
      if (parent && allKeys.has(parent) && !seen.has(parent))
        throw Error(invalid);
    seen.add(messageKey(step));
    if (step.input) seen.add(eventKey(step));
    for (const effect of step.effects) {
      if (
        !effect.uid ||
        seen.has(effect.uid) ||
        /^-?\d+\/(input|v\d+|m)$/.test(effect.uid)
      )
        throw Error(invalid);
      seen.add(effect.uid);
    }
  }
  return { ...r, io: {} };
}
