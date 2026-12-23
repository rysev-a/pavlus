import type { BatchMsg, HelloMsg } from "../agent/pavlus-debug-agent.ts";
import { MAX_STEPS, type Step } from "../application/recording.ts";
import type { Effect } from "@pavlus/core";
import type { EffectOrigin } from "@pavlus/devtools";

export function developmentOnly() {
  if (process.env.NODE_ENV !== "development")
    throw Error("Full-stack tracing requires NODE_ENV=development");
}

type Meta = Record<string, string | number | boolean>;
export type Observed = Pick<Effect, "plugin" | "type"> & {
  summary?: string;
  detail?: Meta;
};
type Observation = {
  runtime: string;
  id: string;
  effects?: Observed[];
  parents?: string[];
  input?: Step["input"];
  direct?: boolean;
  context?: Meta;
  note?: string;
  action?: boolean;
};

// No user payloads, headers, queries or state snapshots cross this boundary.
// One sequence per recording. A browser's local sequence is never a graph key.
export function createCollector(name: string) {
  developmentOnly();
  const appId = name;
  const replay: Step[] = [];
  const plugins = new Set<string>();
  const listeners = new Set<(batch: BatchMsg) => void>();
  let seq = 0;
  function record({
    runtime,
    id,
    effects = [],
    parents = [],
    input,
    direct,
    context,
    note,
    action,
  }: Observation) {
    const time = Date.now();
    const [cause, ...others] = new Set(parents);
    const step: Step = {
      type: "step",
      appId,
      seq: ++seq,
      time,
      runtime,
      cause,
      causes: others.length ? others : undefined,
      input,
      direct,
      message: { id, ctx: context, origin: action ? "action" : undefined },
      note,
      effects: effects.map(({ plugin, type, summary, detail }, index) => {
        if (plugins.size < 256) plugins.add(plugin);
        return {
          uid: seq + "/e" + index,
          plugin,
          type,
          time,
          summary: summary ?? "",
          detail: detail ?? {},
        };
      }),
    };
    replay.push(step);
    if (replay.length > MAX_STEPS) replay.shift();
    for (const send of listeners)
      send({ source: "__pavlus_agent__", batch: [step] });
    return step;
  }
  function hello(): HelloMsg {
    return {
      source: "__pavlus_agent__",
      type: "hello",
      v: "pavlus-debug 2.0.0",
      apps: [
        {
          id: appId,
          name,
          fullstack: true,
          plugins: [...plugins],
          components: [],
          hasStore: false,
        },
      ],
      history: {},
      redo: {},
      state: {},
      replay: replay.slice(),
      dropped: seq - replay.length,
    };
  }
  function subscribe(send: (batch: BatchMsg) => void) {
    listeners.add(send);
    return () => {
      listeners.delete(send);
    };
  }
  return { record, hello, subscribe };
}
export type Collector = ReturnType<typeof createCollector>;

export function origins() {
  const links = new Map<number, string[]>();
  return {
    add(seq: number, effects: { uid: string }[]) {
      links.set(
        seq,
        effects.map((e) => e.uid),
      );
      if (links.size > MAX_STEPS) links.delete(links.keys().next().value!);
    },
    get(cause?: Pick<EffectOrigin, "seq" | "index">) {
      return cause && links.get(cause.seq)?.[cause.index];
    },
  };
}
