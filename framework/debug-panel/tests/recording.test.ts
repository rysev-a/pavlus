import { Component, createApp } from "@pavlus/client";
import {
  createHttpPlugin,
  httpEffector as http,
} from "@pavlus/client/plugins/http";
import {
  createPavlusDebug,
  type AgentEvent,
} from "../agent/pavlus-debug-agent.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { sample } from "../application/sample.ts";
import {
  ancestors,
  exportTrace,
  importTrace,
  frames,
  maskKeys,
  ingest,
  MAX_STEPS,
  sliceOf,
} from "../application/recording.ts";
import { present } from "../application/present.ts";
import { start, initial } from "../application/model.ts";

test("the child sees local input and output while parent effects carry the full path", () => {
  const record = sample();
  const list = frames(record);
  assert.equal(list.length, 42);
  assert.equal(new Set(list.map((f) => f.key)).size, list.length);
  assert.deepEqual(
    list.slice(0, 7).map((f) => [f.phase, f.path, f.label]),
    [
      ["Capture", "", "board.card.7.save"],
      ["Capture", "board", "card.7.save"],
      ["Capture", "board.card.7", "save"],
      ["Bubble", "board.card.7", "http.request"],
      ["Bubble", "board", "http.request"],
      ["Bubble", "", "http.request"],
      ["Plugin", "board.card.7", "http.request"],
    ],
  );
  assert.equal(
    list[2].visit?.kind === "in" && sliceOf(list[2].visit.state, "title"),
    "Sketch",
  );
  assert.equal(
    list[3].visit?.kind === "out" && list[3].visit.effects[0].onSuccess,
    "saved",
  );
  assert.equal(list[6].step.effects[0].detail.onSuccess, "board.card.7.saved");
  assert.equal(record.steps[4].effects[0].detail.path, "board.cards.7");
});

test("reversed responses retain exact requesting effects and store history across hello", () => {
  const r = sample();
  const [save7, save8, saved8, paint8, saved7, paint7] = r.steps;
  assert.deepEqual(paint7.message.ctx, { request: "save-7" });
  assert.equal(saved7.cause, save7.effects[0].uid);
  assert.equal(saved8.cause, save8.effects[0].uid);
  assert.deepEqual(
    ancestors(r, paint7).map((x) => x.step),
    [saved7, save7],
  );
  assert.deepEqual(
    ancestors(r, paint8).map((x) => x.step),
    [saved8, save8],
  );
  assert.deepEqual(
    r.history.map((h) => h.seq),
    [saved8.seq, saved7.seq],
  );
  assert.deepEqual(
    r.history.map((h) => h.msgId),
    ["board.card.8.saved", "board.card.7.saved"],
  );
  assert.equal(sliceOf(saved8.after, "board.cards.7.title"), "Sketch");
  assert.equal(sliceOf(saved7.after, "board.cards.7.title"), "Wireframes");
  const view = present({
    ...start(initial(), r, "Offline"),
    tab: "travel",
    change: 1,
  });
  assert.deepEqual(
    view.centerBoxes.map((b) => sliceOf(b.data, "title")),
    ["Sketch", "Wireframes"],
  );
  assert.deepEqual(ancestors({ ...r, steps: [paint7] }, paint7), []);
});

test("export removes matching keys, store path values and copies in summaries while keeping routes", () => {
  const r = sample();
  const secret = "should-never-leave";
  const step = r.steps[0];
  step.message.ctx = { token: secret };
  step.message.payload = { name: secret, headers: { Authorization: secret } };
  step.effects[0].summary = secret;
  step.effects[0].detail.body = { password: secret };
  step.after = { token: secret };
  step.visits?.push({
    kind: "out",
    path: "",
    effects: [
      { plugin: "store", type: "set", path: "account.password", value: secret },
    ],
  });
  r.history.push({
    path: "account.password",
    value: secret,
    time: 1,
    type: "set",
    msgId: null,
  });
  r.state = { id: secret, cookie: secret };
  const wire = exportTrace(r, maskKeys + ", name, id");
  assert.ok(!wire.includes(secret));
  const imported = importTrace(wire);
  assert.equal(imported.info.name, "Project board");
  assert.equal(imported.steps[0].message.id, "board.card.7.save");
  assert.equal(frames(imported).length, frames(r).length);
  assert.equal(ancestors(imported, imported.steps.at(-1)!).length, 2);
});

test("invalid files and malformed visits are rejected before rendering", () => {
  const data = JSON.parse(exportTrace(sample(), maskKeys));
  for (const invalid of ["{", "null", JSON.stringify({ ...data, version: 0 })])
    assert.throws(() => importTrace(invalid), /Invalid/);
  const broken = (change: Record<string, unknown>) =>
    JSON.stringify({ ...data, record: { ...data.record, ...change } });
  assert.throws(
    () =>
      importTrace(broken({ info: { ...data.record.info, eachGroups: 42 } })),
    /Invalid/,
  );
  const step = data.record.steps[0];
  assert.throws(
    () =>
      importTrace(broken({ steps: [{ ...step, visits: [{ kind: "in" }] }] })),
    /Invalid/,
  );
  assert.throws(() => importTrace(broken({ steps: [step, step] })), /Invalid/);
});

test("store history rollovers and limits preserve the newest events and leave the previous version intact", () => {
  const r = sample();
  const appId = r.info.id;
  const more = Array.from({ length: MAX_STEPS }, (_, i) => ({
    ...r.steps[0],
    seq: i + 20,
    visits: [],
    effects: [],
  }));
  const [next] = ingest([r], {
    source: "__pavlus_agent__",
    batch: [
      ...more,
      {
        type: "history+",
        appId,
        entries: [{ ...r.history[1], path: "added" }],
        length: 2,
      },
      { type: "history+", appId: "unrelated", entries: [] },
    ],
  });
  assert.equal(next.steps.length, MAX_STEPS);
  assert.equal(next.dropped, r.steps.length);
  assert.equal(next.history.length, 2);
  assert.equal(next.history[1].path, "added");
  assert.equal(r.steps.length, 6);
  assert.equal(r.history[1].path, "board.cards.7");
});

test("real HTTP plugin attributes same-ID sibling replies to the initiating children", async () => {
  const events: AgentEvent[] = [];
  const debug = createPavlusDebug(
    { name: "async" },
    {
      addEventListener() {},
      setTimeout(fn) {
        fn();
      },
      postMessage(msg: any) {
        events.push(...msg.batch);
      },
    },
  );
  const pending: ((response: Response) => void)[] = [];
  const client = createHttpPlugin({
    fetch: () => new Promise<Response>((resolve) => pending.push(resolve)),
  });
  class Child extends Component {
    save() {
      return [
        http.request({
          url: "/save",
          id: "save",
          onSuccess: "saved",
          onError: "error",
        }),
      ];
    }
    saved() {
      return [];
    }
  }
  class Parent extends Component {
    children = {
      left: { component: new Child() },
      right: { component: new Child() },
    };
  }
  const plugins = [client, debug.plugin];
  debug.watch(plugins);
  const app = createApp({ app: new Parent(), plugins, onStep: debug.onStep });
  try {
    app.dispatch({ id: "left.save" });
    app.dispatch({ id: "right.save" });
    pending[1](Response.json({ name: "second" }));
    await new Promise((resolve) => setImmediate(resolve));
    pending[0](Response.json({ name: "first" }));
    await client.settled();
    const steps = events.filter((e) => e.type === "step");
    assert.deepEqual(
      steps.map((s) => s.message.id),
      ["left.save", "right.save", "right.saved", "left.saved"],
    );
    assert.equal(steps[2].cause, steps[1].effects[0].uid);
    assert.equal(steps[3].cause, steps[0].effects[0].uid);
    assert.deepEqual(
      events.filter((e) => e.type === "wait").map((e) => e.uid),
      [steps[2].cause, steps[3].cause],
    );
  } finally {
    app.dispose();
  }
});
