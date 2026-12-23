import { test } from "node:test";
import assert from "node:assert/strict";
import { type Message, type Dispatch } from "@pavlus/core";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { simulate, exportTurn, parse } from "../playground/session.ts";
import { createHttpTrace } from "../fullstack/http.ts";
import { httpObserver } from "../agent/http.ts";

test("root replay and exported tests use exactly the effects the handler returns", () => {
  const input = {
    message: { id: "save", ctx: { tag: "input" } },
    state: {},
  };
  const effect = Object.freeze({ plugin: "http", type: "request" });
  const subject = () => [effect];
  const c = { seq: 1, path: "", json: JSON.stringify(input), subject };
  const [turn] = simulate(subject, input);
  assert.deepEqual(turn.effects, [effect]);
  const { source } = exportTurn(c, turn, "./app.ts", "app", "handler");
  assert.match(source, /const effects = run\(message, state\);/);
  assert.doesNotMatch(source, /withContext/);
});

test("function components replay recipes locally and export a masked fixture", () => {
  const input = {
    message: { id: "save" },
    state: { count: 1, token: "private" },
  };
  const subject = (m: Message) =>
    m.id === "save"
      ? [
          store.update<{ count: number }>(
            (draft) => {
              draft.count++;
            },
            { onSuccess: "changed" },
          ),
          { plugin: "http", type: "request", onSuccess: "done" },
        ]
      : [];
  const turns = simulate(subject, input);
  assert.deepEqual(
    turns.map((t) => t.message.id),
    ["save", "changed"],
  );
  assert.deepEqual(turns[1].state, { count: 2, token: "private" });
  assert.equal(input.state.count, 1);
  const c = { seq: 1, path: "card.7", json: JSON.stringify(input), subject };
  const { source } = exportTurn(c, turns[0], "./card.ts", "card", "handler");
  assert.doesNotMatch(source, /private/);
  assert.match(source, /expect.any\(Function\)/);
  assert.throws(() => exportTurn(c, turns[0], "./card.ts", "bad()", "handler"));
  assert.throws(() => parse('{"__proto__":{}}'));
  assert.throws(
    () =>
      simulate(
        () => [
          store.update<{ count: number }>(
            (s) => {
              s.count++;
            },
            { onSuccess: "loop" },
          ),
        ],
        input,
      ),
    /32 local/,
  );
});

test("HTTP traces connect concurrent requests, cache misses and SQL errors without passing values", async () => {
  process.env.NODE_ENV = "production";
  assert.throws(() => createHttpTrace(), /development/);
  process.env.NODE_ENV = "development";
  const server = createHttpTrace(["products"]);
  const sent = new Map<string, Headers>();
  const http = {
    handle(e: any, _ctx: Dispatch) {
      sent.set(e.ctx.rid, new Headers(e.headers));
    },
  };
  server.onPlugins(["requests", "http", "pg", "idle", "bad name"]);
  server.attach(http);
  const browser = httpObserver("http://localhost:5199/");
  const context: Dispatch = () => {};
  for (const [rid, n] of [
    ["a", 1],
    ["b", 2],
    ["c", 3],
  ] as const) {
    const ctx = { rid, conn: "http" };
    server.handler(() => [])({ id: "list", ctx });
    server.onStep(
      {
        id: "http.request",
        ctx,
        payload: { headers: rid === "c" ? {} : { "x-pavlus-trace": n + ".0" } },
      },
      [{ plugin: "cache", type: "get", key: "private" }],
      { seq: n, visits: [], scopes: [] },
    );
    server.onStep(
      { id: "miss", ctx },
      [
        {
          plugin: "pg",
          type: "query",
          sql: "select private from products where id=$1",
          params: ["private"],
        },
      ],
      {
        seq: n + 3,
        cause: { seq: n, index: 0, plugin: "cache" },
        visits: [],
        scopes: [],
      },
    );
    const respond = { plugin: "http", type: "respond", status: 500, ctx };
    server.onStep(
      { id: "failed", ctx, payload: { error: "private" } },
      [respond],
      {
        seq: n + 6,
        cause: { seq: n + 3, index: 0, plugin: "pg" },
        visits: [],
        scopes: [],
      },
    );
    http.handle(respond, context);
  }
  assert.equal(sent.get("c")!.has("x-pavlus-trace"), false);
  let seq = 0;
  for (const [rid, n] of [
    ["b", 2],
    ["a", 1],
  ] as const) {
    const origin = { seq: n, index: 0, plugin: "http" };
    await browser.fetchTrace("/api", {}, origin, async (_, init) => {
      assert.equal(new Headers(init?.headers).get("x-pavlus-trace"), n + ".0");
      return new Response(null, { headers: sent.get(rid) });
    });
    const trace = browser.consume(origin, "app", "start" + n, () => --seq, 1)!;
    const [cache, pg, failed] = trace.steps;
    assert.deepEqual(cache.serverPlugins, ["requests", "http", "pg", "idle"]);
    assert.equal(cache.cause, "start" + n);
    assert.equal(pg.cause, cache.effects[0].uid);
    assert.equal(failed.cause, pg.effects[0].uid);
    assert.equal(trace.cause, failed.effects[0].uid);
    assert.equal(pg.effects[0].detail.tables, "products");
    assert.equal(pg.effects[0].detail.parameters, 1);
    assert.match(cache.note!, /list/);
    assert.match(failed.note!, /Error/);
    assert.doesNotMatch(JSON.stringify(trace), /private/);
    assert.equal(
      browser.consume(origin, "app", "other", () => --seq, 1),
      undefined,
    );
  }
  await browser.fetchTrace(
    "https://example.org/",
    {},
    { seq: 3, index: 0, plugin: "http" },
    async (_, init) => {
      assert.equal(new Headers(init?.headers).has("x-pavlus-trace"), false);
      return new Response(null);
    },
  );
});
