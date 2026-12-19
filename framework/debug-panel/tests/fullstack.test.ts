import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerApp, pgEffector as pg, sql } from "@pavlus/server";
import { createCollector } from "../fullstack/collector.ts";
import { createFullstackTrace } from "../fullstack/server.ts";
import { servePanel } from "../fullstack/panel.ts";
import { branch, isolate, flowLine } from "../application/causality.ts";
import {
  MAX_STEPS,
  ingest,
  causeIndex,
  messageKey,
  exportTrace,
  importTrace,
  maskKeys,
} from "../application/recording.ts";

process.env.NODE_ENV = "development";

test("the collector and its listener refuse non-development environments", async () => {
  for (const mode of ["test", "production", ""]) {
    process.env.NODE_ENV = mode;
    assert.throws(() => createFullstackTrace("demo"), /development/);
    await assert.rejects(
      servePanel({
        hello: () => {
          throw Error();
        },
        subscribe: () => () => {},
      }),
      /development/,
    );
  }
  process.env.NODE_ENV = "development";
});

test("normal server plugins keep distinct effect origins for out-of-order replies", async () => {
  const trace = createFullstackTrace("demo", ["users"]);
  const pending: Array<() => void> = [];
  const server = createServerApp({
    onStep: trace.onStep,
    app: (m) =>
      m.id.startsWith("get")
        ? [
            pg.query(sql`select * from users where id=${m.payload}`, {
              replyTo: "got",
            }),
          ]
        : [],
    plugins: [
      {
        name: "pg",
        handle(e, ctx) {
          pending.push(() =>
            ctx.dispatch({
              id: e.replyTo,
              payload: { rows: ["secret row"], rowCount: 1 },
            }),
          );
        },
      },
    ],
  });
  try {
    server.dispatch({ id: "getA", payload: "private value" });
    server.dispatch({ id: "getB", payload: "private value" });
    pending[1]();
    pending[0]();
    const [a, b, y, x] = ingest([], trace.hello())[0].steps;
    assert.equal(x.cause, a.effects[0].uid);
    assert.equal(y.cause, b.effects[0].uid);
    assert.equal(x.runtime, "PostgreSQL");
    assert.deepEqual(x.message.ctx, { rows: 1 });
    assert.deepEqual(a.effects[0].detail, {
      operation: "SELECT",
      tables: "users",
      parameters: 1,
    });
    assert.doesNotMatch(
      JSON.stringify(trace.hello()),
      /secret row|private value|select \*/,
    );
  } finally {
    await server.shutdown();
  }
});

test("simultaneous SQL joins preserve every dependency and the selected flow through a fork", () => {
  const trace = createCollector("demo");
  const a = trace.record({
    runtime: "Node.js",
    id: "a",
    effects: [{ plugin: "pg", type: "query" }],
  });
  const b = trace.record({
    runtime: "Node.js",
    id: "b",
    effects: [{ plugin: "pg", type: "query" }],
  });
  const replies = [a, b].map((step) =>
    trace.record({
      runtime: "PostgreSQL",
      id: "rows",
      parents: [step.effects[0].uid],
    }),
  );
  const refresh = trace.record({
    runtime: "Node.js",
    id: "refresh",
    parents: replies.map(messageKey),
    effects: [{ plugin: "ws", type: "send" }],
  });
  const raw = exportTrace(ingest([], trace.hello())[0], maskKeys);
  const index = causeIndex(importTrace(raw));
  const why = branch(index, refresh.effects[0].uid, "why");
  assert(why.has(messageKey(a)) && why.has(messageKey(b)));
  for (const [only, other] of [
    [a, b],
    [b, a],
  ]) {
    const isolated = flowLine(index, isolate(index, messageKey(only)));
    assert(isolated.nodes.has(refresh.effects[0].uid));
    assert(isolated.nodes.has(messageKey(only)));
    assert(!isolated.nodes.has(messageKey(other)));
  }
  const bad = JSON.parse(raw);
  bad.record.steps[1].causes = [messageKey(refresh)];
  assert.throws(() => importTrace(JSON.stringify(bad)), /Invalid/);
});

test("an error is linked to its query while raw values stay on the server", async () => {
  const trace = createFullstackTrace("failure");
  const error = new Error("sensitive exception");
  const query = trace.query(async () => {
    throw error;
  });
  await assert.rejects(
    query(sql`select 'private text' from personal where token=${"password"}`),
    error,
  );
  const [request, reply] = ingest([], trace.hello())[0].steps;
  assert.equal(reply.message.id, "error");
  assert.equal(reply.cause, request.effects[0].uid);
  assert.equal(reply.runtime, "PostgreSQL");
  assert.doesNotMatch(
    JSON.stringify(trace.hello()),
    /exception|private text|password|personal/,
  );
});

test("a bounded replay does not reconnect an evicted cause to a newer step", () => {
  const trace = createCollector("demo");
  const first = trace.record({ runtime: "Node.js", id: "old" });
  for (let i = 0; i < MAX_STEPS; i++)
    trace.record({
      runtime: "Node.js",
      id: "tick",
      parents: [messageKey(first)],
    });
  const r = ingest([], trace.hello())[0];
  assert.equal(r.steps.length, MAX_STEPS);
  assert.equal(r.dropped, 1);
  assert.equal(
    branch(causeIndex(r), messageKey(r.steps.at(-1)!), "why").size,
    1,
  );
});

test("a coalesced refresh joins both writes and fans out to parallel reads", async () => {
  const trace = createFullstackTrace("fanout");
  const target = {};
  const pending: Promise<void>[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = trace.query(async (q) => {
    if (q.params[0] === 1) await gate;
    return { rows: [], fields: [], rowCount: 1 };
  });
  const server = createServerApp({
    onStep: trace.onStep,
    app: (m) => [{ plugin: "live", type: "change", key: m.payload }],
    plugins: [
      trace.plugin({
        name: "live",
        handle(e) {
          pending.push(
            read(sql`update posts set likes=likes+1 where id=${e.key}`).then(
              () => trace.queue(target),
            ),
          );
        },
      }),
    ],
  });
  try {
    server.dispatch({ id: "first", payload: 1 });
    server.dispatch({ id: "second", payload: 2 });
    await pending[1];
    release();
    await pending[0];
    await trace.refresh(target, "other", async () => {
      await Promise.all([read(sql`select 1`), read(sql`select 2`)]);
      await read(sql`select 3`);
      trace.mark("diff");
    });
    const r = ingest([], trace.hello())[0];
    const index = causeIndex(r);
    const refresh = r.steps.find((st) => st.message.id === "live.refresh")!;
    const parents = [refresh.cause, ...refresh.causes!];
    assert.equal(parents.length, 2);
    assert.deepEqual(
      parents.map((parent) => {
        const path = branch(index, parent!, "why");
        return r.steps
          .filter((st) => !st.cause && path.has(messageKey(st)))
          .map((st) => st.message.id);
      }),
      [["second"], ["first"]],
    );
    const [left, right, last] = r.steps.filter(
      (st) => st.effects[0]?.detail.operation === "SELECT",
    );
    assert.equal(left.cause, messageKey(refresh));
    assert.equal(right.cause, messageKey(refresh));
    assert.equal(last.causes?.length, 1);
    const why = branch(index, messageKey(r.steps.at(-1)!), "why");
    assert.equal(why.size, index.nodes.size);
  } finally {
    await server.shutdown();
  }
});
