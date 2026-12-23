import type { Message, Effect } from "@pavlus/core";
import type { StepTrace } from "@pavlus/devtools";
import type { ServerPlugin } from "@pavlus/server";
import { developmentOnly, type Observed } from "./collector.ts";
import { queryInfo } from "./server.ts";

type Call = {
  id: string;
  seq: number;
  parent?: string;
  effects: Observed[];
  ms: number;
  rows?: number;
  error?: boolean;
};
const name = (value: string) =>
  /^[a-zA-Z][\w.-]{0,63}$/.test(value) ? value : "unknown";

// Per-request structural data only. The client token is echoed for validation,
// never trusted as the parent of any other request.
export function createHttpTrace(publicTables: string[] = []) {
  developmentOnly();
  let plugins: string[] = [];
  const tables = new Set(publicTables);
  const pending = new Map<
    string,
    { token: string; start: number; calls: Call[]; truncated?: boolean }
  >();
  const routes = new Map<string, string>();
  function handler(app: (message: Message) => Effect[]) {
    return (message: Message) => {
      const rid = message.ctx?.rid;
      if (
        typeof rid === "string" &&
        message.ctx?.conn === "http" &&
        !pending.has(rid)
      ) {
        if (routes.size >= 512) routes.delete(routes.keys().next().value!);
        routes.set(rid, name(message.id));
      }
      return app(message);
    };
  }
  function onStep(m: Message, effects: Effect[], trace?: StepTrace) {
    const rid = m.ctx?.rid;
    if (typeof rid !== "string" || !trace) return;
    const route = routes.get(rid);
    routes.delete(rid);
    if (m.id === "http.request") {
      const token = (m.payload as { headers?: Record<string, string> })
        ?.headers?.["x-pavlus-trace"];
      if (!token || !/^[-\d]{1,16}\.\d{1,6}$/.test(token)) return;
      if (pending.size >= 512) pending.delete(pending.keys().next().value!);
      pending.set(rid, { token, start: performance.now(), calls: [] });
    }
    const session = pending.get(rid);
    if (!session) return;
    if (m.id === "http.aborted" || m.id === "request.done") {
      pending.delete(rid);
      return;
    }
    const { cause, seq } = trace;
    const rows = (m.payload as { rows?: unknown })?.rows;
    if (session.calls.length >= 32 || effects.length > 32)
      session.truncated = true;
    if (!session.truncated)
      session.calls.push({
        id: name(m.id),
        ...(route && m.id === "http.request" && { route }),
        seq,
        ms: Math.round((performance.now() - session.start) * 100) / 100,
        ...(cause && { parent: cause.seq + "." + cause.index }),
        ...(Array.isArray(rows) && { rows: rows.length }),
        ...(/error|fail|timeout/i.test(m.id) && { error: true }),
        effects: effects.slice(0, 32).map((e) => {
          if (
            e.plugin === "pg" &&
            e.type === "query" &&
            typeof e.sql === "string"
          )
            return queryInfo(
              e.sql,
              Array.isArray(e.params) ? e.params.length : 0,
              tables,
            );
          return {
            plugin: name(e.plugin),
            type: name(e.type),
            ...(e.plugin === "http" &&
              e.type === "respond" && {
                detail: { status: Number(e.status ?? 200) },
              }),
          };
        }),
      });
  }
  function attach(http: ServerPlugin) {
    const handle = http.handle.bind(http);
    http.handle = (effect, ctx) => {
      const rid = effect.ctx?.rid;
      if (typeof rid === "string" && effect.type === "respond") {
        const session = pending.get(rid);
        pending.delete(rid);
        if (session) {
          const { token, calls } = session;
          const encode = () =>
            Buffer.from(JSON.stringify({ token, calls, plugins })).toString(
              "base64url",
            );
          let value = encode();
          if (session.truncated || value.length > 6000)
            value = Buffer.from(
              JSON.stringify({ token, truncated: true }),
            ).toString("base64url");
          effect = {
            ...effect,
            headers: {
              ...(effect.headers as object),
              "x-pavlus-trace": value,
              "cache-control": "no-store",
            },
          };
        }
      }
      return handle(effect, ctx);
    };
  }
  return {
    onPlugins(names: readonly string[]) {
      plugins = names.filter((id) => name(id) === id).slice(0, 32);
    },
    onStep: Object.assign(onStep, { trace: true as const }),
    attach,
    handler,
  };
}
