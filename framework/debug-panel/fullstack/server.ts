import { debugInfo } from "@pavlus/devtools/dispatch";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Effect, Message } from "@pavlus/core";
import type { StepTrace } from "@pavlus/devtools";
import type { ServerPlugin, SqlQuery, PgQueryReply } from "@pavlus/server";
import { createCollector, origins, type Observed } from "./collector.ts";
import { messageKey } from "../application/recording.ts";

type Client = {
  tab: number;
  viewer?: number;
  incoming: ReturnType<typeof origins>;
  outgoing: ReturnType<typeof origins>;
  serial: number;
};
// One scope per plugin invocation or queued refresh. Awaited batches
// depend on the previous batch. Sibling queries share the same inputs.
type Scope = {
  parent: string;
  inputs?: string[];
  results: string[];
  pending: number;
  client?: Client;
};
const recipient = (c: Client) =>
  c.viewer ? "User " + c.viewer : "Tab " + c.tab;
const describe = (c: Client) =>
  "Tab " + c.tab + (c.viewer ? " · User " + c.viewer : "");
// Only statement kinds and explicitly public relation names may leave the
// server. Parameter values, returned rows and exception text stay private.
export function queryInfo(
  sql: string,
  count: number,
  tables: Set<string>,
): Observed {
  const operation =
    /^\s*(select|insert|update|delete|with)\b/i.exec(sql)?.[1].toUpperCase() ??
    "SQL";
  const relations = new Set<string>();
  for (const [, name] of sql.matchAll(/\b(?:from|join|update|into)\s+(\w+)/gi))
    if (tables.has(name)) relations.add(name);
  const names = [...relations].join(", ");
  return {
    plugin: "pg",
    type: "query",
    summary: names || operation,
    detail: { operation, parameters: count, ...(names && { tables: names }) },
  };
}
const identifier = (s: unknown): s is string =>
  typeof s === "string" && /^[a-zA-Z][\w.-]{0,47}$/.test(s);

// Browser-local IDs are resolved exclusively inside the socket that sent them.
// The client cannot specify a global parent, viewer, or server runtime.
export function createFullstackTrace(
  name: string,
  publicTables: string[] = [],
) {
  const tables = new Set(publicTables);
  function pair(e: Effect): Observed {
    if (e.plugin === "pg" && e.type === "query" && typeof e.sql === "string")
      return queryInfo(
        e.sql,
        Array.isArray(e.params) ? e.params.length : 0,
        tables,
      );
    return { plugin: e.plugin, type: e.type };
  }
  const { record, hello, subscribe } = createCollector(name);
  const scope = new AsyncLocalStorage<Scope>();
  const clients = new Map<string, Client>();
  const source = new WeakMap<Message, string>();
  const server = origins();
  const refreshes = new WeakMap<object, Set<string>>();
  let tabs = 0,
    direct = 0;
  function browser(c: Client, data: Record<string, unknown>) {
    const { id, seq, input, effects, parent, index, frame, slot, count } = data;
    if (
      typeof seq !== "number" ||
      !Number.isSafeInteger(seq) ||
      !identifier(id) ||
      !Array.isArray(effects) ||
      effects.length > 32 ||
      !effects.every(
        (e) => Array.isArray(e) && identifier(e[0]) && identifier(e[1]),
      )
    )
      return;
    const cause =
      id === "receive" && typeof frame === "number"
        ? c.outgoing.get({ seq: frame, index: 0 })
        : typeof parent === "number"
          ? c.incoming.get({
              seq: parent,
              index:
                typeof index === "number" && Number.isInteger(index)
                  ? index
                  : 0,
            })
          : undefined;
    const step = record({
      id,
      runtime: describe(c),
      parents: cause ? [cause] : [],
      direct: id === "perform" || id === "applyBlock",
      input: identifier(input)
        ? { plugin: id === "send" ? "dom" : "ws", type: input }
        : undefined,
      effects: effects.map(([plugin, type]) => ({
        plugin,
        type,
        ...(plugin === "dom" &&
        identifier(slot) &&
        typeof count === "number" &&
        Number.isSafeInteger(count)
          ? { summary: slot, detail: { slot, count } }
          : {}),
      })),
    });
    c.incoming.add(seq, step.effects);
  }
  function incoming(m: Message, dispatch: (m: Message) => void) {
    const conn = String(m.ctx?.connId);
    if (m.id === "ws.open")
      clients.set(conn, {
        tab: ++tabs,
        serial: 0,
        incoming: origins(),
        outgoing: origins(),
      });
    const c = clients.get(conn);
    if (c && m.id === "ws.message") {
      const payload = m.payload as { data: string };
      let packet;
      try {
        packet = JSON.parse(payload.data);
      } catch {
        /* let the application handle malformed frames */
      }
      if (packet?.__pavlus && typeof packet.__pavlus === "object") {
        browser(c, packet.__pavlus);
        return;
      }
      if (Number.isSafeInteger(packet?.__pv)) {
        const uid = c.incoming.get({ seq: packet.__pv, index: 0 });
        if (uid) source.set(m, uid);
        delete packet.__pv;
        payload.data = JSON.stringify(packet);
      }
    }
    dispatch(m);
    if (m.id === "ws.close") clients.delete(conn);
  }
  function dependencies(s?: Scope) {
    return !s
      ? []
      : s.results.length
        ? s.results.slice()
        : (s.inputs ?? [s.parent]);
  }
  function observe(m: Message, effects: Effect[], trace?: StepTrace) {
    const c = clients.get(String(m.ctx?.connId));
    const cause = source.get(m) ?? server.get(trace?.cause);
    const input = trace?.event;
    const active = scope.getStore();
    // A plugin can send a new message through its startup dispatcher after
    // asynchronous work. The active server operation still owns that reply.
    const parents =
      active && (active.parent === cause || (!cause && !input))
        ? dependencies(active)
        : cause
          ? [cause]
          : [];
    const pg = trace?.cause?.plugin === "pg";
    const rows = pg
      ? (m.payload as Partial<PgQueryReply>)?.rowCount
      : undefined;
    const step = record({
      runtime: pg ? "PostgreSQL" : "Node.js",
      id: m.id,
      input: input && {
        plugin: input.plugin,
        type: input.type,
        registeredBy: server.get(input.registeredBy),
      },
      effects: effects.map(pair),
      parents,
      context: typeof rows === "number" ? { rows } : undefined,
      note: typeof rows === "number" ? rows + " rows" : c && recipient(c),
    });
    if (trace) server.add(trace.seq, step.effects);
  }
  const onStep = Object.assign(observe, {
    trace: true,
    direct(effect: Effect) {
      const seq = --direct;
      const s = scope.getStore();
      const c = clients.get(String(effect.connId));
      const step = record({
        runtime: "Node.js",
        id: "perform",
        direct: true,
        parents: dependencies(s),
        effects: [{ ...pair(effect), summary: c && recipient(c) }],
      });
      server.add(seq, step.effects);
      return { seq, index: 0, plugin: effect.plugin };
    },
  });
  function plugin(name: string, p: ServerPlugin): ServerPlugin {
    return {
      ...p,
      init(dispatch) {
        p.init?.(name === "ws" ? (m) => incoming(m, dispatch) : dispatch);
      },
      handle(e, dispatch) {
        const parent = server.get(debugInfo(dispatch)?.trace?.origin);
        if (!parent) return p.handle(e, dispatch);
        if (e.plugin === "ws" && e.type === "send") {
          const c = clients.get(e.connId ?? e.ctx?.connId);
          if (
            c &&
            e.data &&
            typeof e.data === "object" &&
            Object.getPrototypeOf(e.data) === Object.prototype
          ) {
            const seq = ++c.serial;
            c.outgoing.add(seq, [{ uid: parent }]);
            return p.handle({ ...e, data: { ...e.data, __pv: seq } }, dispatch);
          }
        }
        scope.run(
          {
            parent,
            results: [],
            pending: 0,
            client: clients.get(e.ctx?.connId),
          },
          () => p.handle(e, dispatch),
        );
      },
    };
  }

  function mark(id: string, effects: Effect[] = [], viewer?: number) {
    const s = scope.getStore();
    if (!s) return;
    const step = record({
      id,
      runtime: "Node.js",
      parents: dependencies(s),
      context: viewer ? { viewer } : undefined,
      note: s.client && describe(s.client),
      action: effects.length > 0 || id === "navigate",
      effects: effects.map(pair),
    });
    s.parent = step.effects[0]?.uid ?? messageKey(step);
    s.results = [];
    s.inputs = undefined;
  }
  function queue(target: object) {
    const causes = refreshes.get(target) ?? new Set<string>();
    for (const cause of dependencies(scope.getStore())) causes.add(cause);
    refreshes.set(target, causes);
  }
  function refresh(target: object, conn: string, work: () => Promise<void>) {
    const parents = [...(refreshes.get(target) ?? [])];
    refreshes.delete(target);
    const client = clients.get(conn);
    const step = record({
      id: "live.refresh",
      runtime: "Node.js",
      parents,
      note: client && describe(client),
    });
    return scope.run(
      { parent: messageKey(step), results: [], pending: 0, client },
      work,
    );
  }
  function viewer(conn: string, id: number) {
    const client = clients.get(conn);
    if (client) client.viewer = id;
  }
  function query(run: (q: SqlQuery) => Promise<PgQueryReply>) {
    return async (q: SqlQuery) => {
      const s = scope.getStore();
      if (s) {
        if (!s.pending) {
          s.inputs = dependencies(s);
          s.results = [];
        }
        s.pending++;
      }
      const info = queryInfo(q.sql, q.params.length, tables);
      const request = record({
        id: "database.query",
        runtime: "Node.js",
        parents: s?.inputs,
        effects: [info],
        note: info.summary,
      });
      const start = performance.now();
      function reply(id: string, rows?: number | null) {
        const ms = Math.round((performance.now() - start) * 10) / 10;
        const result = record({
          id,
          runtime: "PostgreSQL",
          parents: [request.effects[0].uid],
          context: { ...info.detail, ms, ...(rows != null ? { rows } : {}) },
          note: ms + " ms",
        });
        if (s) {
          s.pending--;
          s.results.push(messageKey(result));
        }
      }
      try {
        const result = await run(q);
        reply("rows", result.rowCount);
        return result;
      } catch (error) {
        reply("error");
        throw error;
      }
    };
  }
  return {
    hello,
    subscribe,
    onStep,
    plugin,
    mark,
    viewer,
    query,
    queue,
    refresh,
  };
}
