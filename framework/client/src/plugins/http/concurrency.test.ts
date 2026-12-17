import { test, expect, vi } from "vitest";
import { createApp, type Diagnostic } from "../../core/mod.ts";
import {
  createHttpPlugin,
  httpEffector as http,
  type Concurrency,
} from "./mod.ts";

function setup(policy?: Concurrency, debounce?: number) {
  const calls: {
    url: string;
    signal: AbortSignal;
    reply: (status?: number) => void;
  }[] = [];
  const plugin = createHttpPlugin({
    fetch: (url, init) =>
      new Promise((resolve) => {
        calls.push({
          url: String(url),
          signal: init!.signal!,
          reply: (status = 200) => resolve(Response.json(url, { status })),
        });
      }),
  });
  const replies: unknown[] = [];
  const diagnostics: Diagnostic[] = [];
  const app = createApp({
    plugins: [plugin],
    onDiagnostic: (event) => diagnostics.push(event),
    app: (message) => {
      if (message.id === "ok" || message.id === "error") {
        replies.push([message.id, message.payload, message.ctx]);
        return [];
      }
      if (message.id === "cancel") return [http.cancel("lookup")];
      return [
        http.request({
          id: "lookup",
          url: message.id,
          onSuccess: "ok",
          onError: "error",
          concurrency: policy,
          debounce,
        }),
      ];
    },
  });
  const send = (id: string) => app.dispatch({ id, ctx: { rid: id } });
  return { app, send, calls, replies, diagnostics, plugin };
}

test("latest aborts the old call and discards late results even when fetch ignores abort", async () => {
  for (const policy of [undefined, "latest"] as const) {
    const t = setup(policy);
    t.send("a");
    t.send("b");
    expect(t.calls[0].signal.aborted).toBe(true);
    t.calls[1].reply();
    t.calls[0].reply();
    await t.plugin.settled();
    expect(t.replies).toEqual([
      ["ok", { status: 200, data: "b" }, { rid: "b" }],
    ]);
    expect(t.diagnostics).toEqual(
      policy
        ? []
        : [
            {
              type: "resource-conflict",
              plugin: "http",
              scope: "",
              id: "lookup",
              previous: "a",
              messageId: "b",
            },
          ],
    );
    t.app.dispose();
  }
});
test("first ignores a duplicate until the first request finishes", async () => {
  const t = setup("first");
  t.send("a");
  t.send("b");
  expect(t.calls.map((c) => c.url)).toEqual(["a"]);
  t.calls[0].reply();
  await t.plugin.settled();
  t.send("c");
  expect(t.calls[1].url).toBe("c");
  t.app.dispose();
  expect(t.calls[1].signal.aborted).toBe(true);
  await t.plugin.settled();
});
test("parallel preserves each reply context and cancellation stops every active request", async () => {
  const t = setup("parallel");
  t.send("a");
  t.send("b");
  t.calls[1].reply();
  t.calls[0].reply();
  await t.plugin.settled();
  expect(t.replies).toEqual([
    ["ok", { status: 200, data: "b" }, { rid: "b" }],
    ["ok", { status: 200, data: "a" }, { rid: "a" }],
  ]);
  t.send("c");
  t.send("d");
  t.send("cancel");
  expect(t.calls.slice(2).every((c) => c.signal.aborted)).toBe(true);
  await t.plugin.settled();
  t.app.dispose();
});
test("queue keeps order through errors and drops waiting jobs on cancel", async () => {
  const t = setup("queue");
  t.send("a");
  t.send("b");
  t.send("c");
  expect(t.calls).toHaveLength(1);
  t.calls[0].reply(500);
  await vi.waitFor(() => expect(t.calls).toHaveLength(2));
  expect(t.calls[1].url).toBe("b");
  expect(t.replies).toMatchObject([["error", { status: 500 }, { rid: "a" }]]);
  t.send("cancel");
  t.calls[1].reply();
  await t.plugin.settled();
  expect(t.calls).toHaveLength(2);
  expect(t.plugin.pending()).toEqual([]);
  t.app.dispose();
});
test("debounce restarts a pending delay, settled waits and disposal clears timers", async () => {
  vi.useFakeTimers();
  try {
    const t = setup("latest", 300);
    t.send("a");
    const done = vi.fn();
    const waiting = t.plugin.settled().then(done);
    await vi.advanceTimersByTimeAsync(200);
    t.send("b");
    await vi.advanceTimersByTimeAsync(299);
    expect(done).not.toHaveBeenCalled();
    expect(t.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.calls[0].url).toBe("b");
    t.calls[0].reply();
    await waiting;
    expect(done).toHaveBeenCalledOnce();
    t.send("c");
    t.app.dispose();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("the first reply can cancel queued writes before they reach the server", async () => {
  const fetch = vi.fn(async () => Response.json({}));
  const plugin = createHttpPlugin({ fetch });
  const save = http.request({
    id: "save",
    url: "/cards",
    concurrency: "queue",
    onSuccess: "stop",
    onError: "stop",
  });
  const app = createApp({
    plugins: [plugin],
    app: (m) => (m.id === "stop" ? [http.cancel("save")] : [save, save]),
  });
  app.dispatch({ id: "go" });
  await plugin.settled();
  expect(fetch).toHaveBeenCalledOnce();
  app.dispose();
});
