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
/** Traverse effect identifiers, never request names or the order replies arrived. */
export function ancestors(r: Recording, step: Step) {
  const byEffect = new Map(
    r.steps.flatMap((s) =>
      s.effects.map((e) => [e.uid, { step: s, effect: e }] as const),
    ),
  );
  const chain = [];
  const seen = new Set<number>([step.seq]);
  while (step.cause) {
    const link = byEffect.get(step.cause);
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
  for (const e of events) {
    if (e.appId !== record.info.id) continue;
    switch (e.type) {
      case "step":
        r.steps.push(e);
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
  if (r.steps.length > MAX_STEPS) {
    r.dropped += r.steps.length - MAX_STEPS;
    r.steps = r.steps.slice(-MAX_STEPS);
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
      after: redact(s.after),
      visits: s.visits?.map((v) =>
        v.kind === "in"
          ? { ...v, state: redact(v.state), message: message(v.message) }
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
    (r.info.eachGroups !== undefined && !strings(r.info.eachGroups)) ||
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
        (s.from === undefined || typeof s.from === "string") &&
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
            (e.scope === undefined || typeof e.scope === "string"),
        ) &&
        (s.visits === undefined ||
          (Array.isArray(s.visits) &&
            s.visits.every(
              (v) =>
                typeof v?.path === "string" &&
                (v.kind === "in"
                  ? typeof v.message?.id === "string"
                  : v.kind === "out" &&
                    Array.isArray(v.effects) &&
                    v.effects.every(effect)),
            ))),
    )
  )
    throw Error(invalid);
  return { ...r, io: {} };
}
