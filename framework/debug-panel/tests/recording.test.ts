import { generateTest, testDraft } from "../application/generate.ts";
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
  causeIndex,
  messageKey,
  eventKey,
  exportTrace,
  importTrace,
  frames,
  maskKeys,
  ingest,
  MAX_STEPS,
  sliceOf,
} from "../application/recording.ts";
import { branch, flowLine, isolate } from "../application/causality.ts";
import { present } from "../application/present.ts";
import { writeHistory, writerAt } from "../application/writes.ts";
import {
  start,
  initial,
  ingestWire,
  navigate,
  timeline,
} from "../application/model.ts";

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
  assert.equal(paint7.message.id, "board.card.7.paint");
  assert.equal(paint8.message.id, "board.card.8.paint");
  assert.equal(paint7.cause, saved7.effects[0].uid);
  assert.equal(paint8.cause, saved8.effects[0].uid);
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
  const plugins = { http: client, debug: debug.plugin };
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
    assert.deepEqual(steps[2].input?.detail, { method: "GET", status: 200 });
    assert.equal(steps[2].input?.type, "response");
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

test("the full graph distinguishes registration, input and replies in masked recordings", () => {
  const r = sample();
  const [start, click, next] = r.steps;
  click.input = {
    plugin: "radio",
    type: "frame",
    label: "alerts",
    detail: { token: "hide-this" },
    registeredBy: start.effects[0].uid,
  };
  next.input = { plugin: "http", type: "response" };
  const index = causeIndex(r);
  assert.equal(index, causeIndex(r));
  assert.equal(index.nodes.get(eventKey(click))?.registration, true);
  assert.deepEqual(
    [...branch(index, messageKey(next), "why")],
    [
      messageKey(next),
      eventKey(next),
      click.effects[0].uid,
      messageKey(click),
      eventKey(click),
      start.effects[0].uid,
      messageKey(start),
    ],
  );
  assert.ok(branch(index, eventKey(click), "next").has(messageKey(next)));
  assert.equal(
    branch(index, eventKey(click), "next").has(messageKey(start)),
    false,
  );
  assert.equal(branch(index, eventKey(click), "all").size, index.nodes.size);
  const json = exportTrace(r, maskKeys);
  assert.ok(!json.includes("hide-this"));
  assert.deepEqual(
    [...causeIndex(importTrace(json)).nodes.keys()],
    [...index.nodes.keys()],
  );
  const cut = { ...r, steps: r.steps.slice(1) };
  assert.deepEqual(
    [...branch(causeIndex(cut), messageKey(click), "why")],
    [messageKey(click), eventKey(click)],
  );
  const invalid = JSON.parse(json);
  invalid.record.steps[0].cause = start.effects[0].uid;
  assert.throws(() => importTrace(JSON.stringify(invalid)), /Invalid/);
});

test("dependency previews round trip offline, mask nested fields and reject malformed paths", () => {
  const record = sample();
  const visit = record.steps[0].visits![0];
  assert.ok(visit.kind === "in");
  visit.reads = {
    rows: [
      { path: ["account", "token"], value: "sensitive-read" },
      { path: ["rows", "0", "display.name"], value: '"Alex"' },
    ],
  };
  const effect = record.steps[0].effects[0];
  effect.changes = {
    rows: [
      {
        path: ["user", "password"],
        before: "sensitive-old",
        after: "sensitive-new",
      },
      { path: ["count"], before: "4", after: "5" },
    ],
    limited: true,
  };
  const json = exportTrace(record, maskKeys);
  assert.doesNotMatch(json, /sensitive-/);
  const loaded = importTrace(json);
  const view = start(initial(), loaded, "Offline");
  const handler = present({ ...view, cursor: 0 });
  assert.deepEqual(
    handler.readFields.map((f) => [f.name, f.value]),
    [
      ["account.token", "[redacted]"],
      ['rows[0]["display.name"]', '"Alex"'],
    ],
  );
  const cursor = frames(loaded).findIndex((f) => f.key === effect.uid);
  const plugin = present({ ...view, cursor });
  assert.equal(plugin.showReads, false);
  assert.equal(plugin.stateChanges[0].limited, true);
  assert.deepEqual(
    plugin.stateChanges[0].fields.map((f) => [f.before, f.after]),
    [
      ["[redacted]", "[redacted]"],
      ["4", "5"],
    ],
  );
  const badRead = JSON.parse(json);
  badRead.record.steps[0].visits[0].reads.rows[0].path = ["a", 1];
  assert.throws(() => importTrace(JSON.stringify(badRead)), /Invalid/);
  const badChange = JSON.parse(json);
  delete badChange.record.steps[0].effects[0].changes.rows[0].before;
  assert.throws(() => importTrace(JSON.stringify(badChange)), /Invalid/);
  const badBase = JSON.parse(json);
  badBase.record.steps[0].visits[0].reads.base = [1];
  assert.throws(() => importTrace(JSON.stringify(badBase)), /Invalid/);
});

test("nested keyed children trace local reads to their own writes, including offline", () => {
  const old = process.env.NODE_ENV;
  const record = (() => {
    process.env.NODE_ENV = "development";
    try {
      return sample();
    } finally {
      if (old === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = old;
    }
  })();
  for (const r of [record, importTrace(exportTrace(record, "title"))]) {
    const state = start(initial(), r, "Offline");
    const list = timeline(state);
    for (const id of ["7", "8"]) {
      const path = "board.card." + id;
      const cursor = list.findIndex(
        (f) => f.path === path && f.label === "paint",
      );
      const view = present({ ...state, cursor });
      const title = view.readFields.find((row) => row.name === "title")!;
      const uid = r.steps.find((s) => s.message.id === path + ".saved")!
        .effects[0].uid;
      assert.deepEqual(title.target, {
        uid,
        path: ["board", "cards", id, "title"],
      });
      const detail = present({
        ...navigate(state, uid),
        tab: "causality",
        isolated: { ...isolate(causeIndex(r), uid), field: title.target!.path },
      });
      assert.equal(detail.writer?.name, "board.cards[" + id + "].title");
      assert.equal(detail.writer?.position, "1 / 1");
      if (r !== record) {
        assert.equal(title.value, "[redacted]");
        assert.equal(detail.writer?.detail, "[redacted] → [redacted]");
      }
    }
  }
});

test("writes follow execution order, distinguish dotted keys and exclude later effects from reads", () => {
  const r = sample();
  r.info.stateEpoch = 0;
  const item = r.steps[0];
  const literal = ["a.b"],
    nested = ["a", "b"];
  const write = (uid: string, path: string[]) => ({
    ...item.effects[0],
    uid,
    changes: { rows: [{ path, before: "0", after: "1" }] },
  });
  const first = {
    ...item,
    stateEpoch: 0,
    effects: [write("one", literal), write("two", nested)],
  };
  const direct = {
    ...item,
    seq: -1,
    stateEpoch: 0,
    direct: true,
    effects: [write("three", nested)],
  };
  const later = {
    ...item,
    seq: 2,
    stateEpoch: 0,
    effects: [
      write("four", nested),
      write("five", nested),
      { ...write("same", nested), changes: { rows: [] } },
    ],
  };
  r.steps = [first, direct, later];
  assert.equal(writerAt(r, first)!(literal), undefined);
  assert.equal(writerAt(r, later)!(literal)?.uid, "one");
  assert.equal(writerAt(r, later)!(nested)?.uid, "three");
  assert.equal(writerAt(r, later, "after")!(nested)?.uid, "five");
  assert.equal(writerAt(r)!(["a"])?.uid, "five");
  assert.deepEqual(
    writeHistory(r, nested).map((w) => w.uid),
    ["two", "three", "four", "five"],
  );
  const trimmed = { ...r, steps: [later] };
  assert.equal(writerAt(trimmed, later)!(nested), undefined);
  const undo = { ...r, info: { ...r.info, stateEpoch: 1 } };
  assert.equal(writerAt(undo)!(nested), undefined);
  assert.equal(writerAt(undo, later)!(nested)?.uid, "three");
  const partial = {
    ...item,
    stateEpoch: 0,
    seq: 3,
    effects: [{ ...item.effects[0], changes: { rows: [], limited: true } }],
  };
  assert.equal(
    writerAt({ ...r, steps: [...r.steps, partial] })!(nested),
    undefined,
  );
  const replaced = {
    ...item,
    stateEpoch: 0,
    seq: 3,
    effects: [write("parent", ["a"])],
  };
  assert.equal(
    writerAt({ ...r, steps: [...r.steps, replaced] })!(nested),
    undefined,
  );
});

test("repeated visits to the same component display the selected invocation's own reads", () => {
  const r = sample();
  const step = r.steps[0];
  step.visits = ["first", "second"].flatMap((key) => [
    {
      kind: "in" as const,
      path: "card",
      message: { id: key },
      reads: { rows: [{ path: [key], value: "1" }] },
    },
    {
      kind: "out" as const,
      path: "card",
      effects: [{ plugin: "store", type: "set", path: key }],
    },
  ]);
  const state = start(initial(), r, "Offline");
  for (const cursor of [2, 3]) {
    const view = present({ ...state, cursor });
    assert.equal(view.readFields[0].name, "second");
  }
});

test("flow isolation includes the original inputs and registration but skips 999 parallel requests", () => {
  const record = sample();
  const [init, click, result] = record.steps;
  click.input = {
    plugin: "dom",
    type: "click",
    registeredBy: init.effects[0].uid,
  };
  const source = click.effects[0];
  click.effects = Array.from({ length: 1000 }, (_, i) => ({
    ...source,
    uid: "request-" + i,
  }));
  const replies = click.effects.map((e, i) => ({
    ...result,
    seq: 100 + i,
    cause: e.uid,
    input: { plugin: "http", type: "response" },
    effects: [],
  }));
  record.steps = [init, click, ...replies];
  const chosen = replies[859];
  const id = messageKey(chosen);
  const index = causeIndex(record);
  const pin = isolate(index, id);
  const only = flowLine(index, pin);
  assert.deepEqual(
    [...only.nodes.keys()],
    [
      id,
      eventKey(chosen),
      "request-859",
      messageKey(click),
      eventKey(click),
      init.effects[0].uid,
      messageKey(init),
    ],
  );
  assert.deepEqual(only.children.get(messageKey(click)), ["request-859"]);
  assert.equal(only.nodes.get(eventKey(click))?.registration, true);
  assert.equal(index.children.get(messageKey(click))?.length, 1000);
  assert.equal(index.nodes.get(messageKey(click))?.parent, eventKey(click));
  const isolated = navigate(
    {
      ...start(initial(), record, "Live"),
      isolated: pin,
      tab: "causality",
      query: "no match",
    },
    id,
  );
  assert.deepEqual(
    present(isolated).rows.map((r) => r.key),
    [messageKey(init), messageKey(click), id],
  );
  const parent = navigate(isolated, messageKey(click));
  const view = present(parent);
  assert.equal(view.rows.length, 3);
  assert.deepEqual(
    view.continuations.filter((o) => o.selected).map((o) => o.key),
    ["request-859"],
  );
  assert.equal(
    view.boxes.find((b) => b.title === "Output")?.lines[0].value,
    "[1]",
  );
  assert.equal(parent.query, "no match");
  assert.equal(parent.follow, false);
  const missing = flowLine(causeIndex({ ...record, steps: [chosen] }), pin);
  assert.equal(missing.nodes.size, 2);
  assert.equal(missing.nodes.get(eventKey(chosen))?.parent, "request-859");
});

test("isolation follows a single reply through a fork and never auto-starts a second user action", () => {
  const r = sample();
  const [send, other, reply] = r.steps;
  const first = send.effects[0],
    second = other.effects[0];
  send.effects = [first, second];
  reply.cause = second.uid;
  const repeated = { ...reply, seq: 100, effects: [] };
  const click = {
    ...reply,
    seq: 101,
    cause: undefined,
    input: { plugin: "dom", type: "click", registeredBy: first.uid },
    effects: [],
  };
  r.steps = [send, repeated, reply, click];
  const index = causeIndex(r);
  const mid = isolate(index, messageKey(send));
  assert.equal(mid.end, reply.effects[0].uid);
  assert.deepEqual(
    [...flowLine(index, mid).nodes.keys()],
    [
      reply.effects[0].uid,
      messageKey(reply),
      eventKey(reply),
      second.uid,
      messageKey(send),
    ],
  );
  assert.equal(isolate(index, first.uid).end, first.uid);
  assert.equal(isolate(index, eventKey(click)).end, messageKey(click));
  const pending = causeIndex({ ...r, steps: [send] });
  assert.equal(isolate(pending, messageKey(send)).end, first.uid);
});

test("live isolation extends the confirmed reply even when another branch becomes longer", () => {
  const r = sample();
  const [send, other, reply, paint, late, otherPaint] = r.steps;
  send.effects = [send.effects[0], other.effects[0]];
  r.steps = [send];
  const pin = isolate(causeIndex(r), messageKey(send));
  const state = navigate(
    { ...start(initial(), r, "Live"), tab: "causality", isolated: pin },
    pin.anchor,
  );
  const arrive = (s: typeof state, batch: typeof r.steps) =>
    ingestWire(s, { source: "__pavlus_agent__", batch });
  const first = arrive(state, [reply]);
  assert.equal(first.isolated?.end, reply.effects[0].uid);
  const parallel = arrive(first, [late, otherPaint]);
  assert.equal(parallel.isolated?.end, first.isolated?.end);
  const final = arrive(parallel, [paint]);
  assert.equal(final.isolated?.end, paint.effects[0].uid);
  assert.deepEqual(
    present(final).rows.map((r) => r.key),
    [send, reply, paint].map(messageKey),
  );
});

test("isolation stays pinned during live traffic and expires on eviction", () => {
  const r = sample();
  const focus = messageKey(r.steps[4]);
  const pinned = navigate(
    {
      ...start(initial(), r, "Live"),
      tab: "causality",
      isolated: isolate(causeIndex(r), focus),
    },
    focus,
  );
  const extra = Array.from({ length: MAX_STEPS }, (_, i) => ({
    ...r.steps[0],
    seq: 100 + i,
    effects: [],
    visits: [],
    message: { id: "noise" },
  }));
  const next = ingestWire(pinned, {
    source: "__pavlus_agent__",
    batch: extra.slice(0, 30),
  });
  assert.equal(timeline(next)[next.cursor].key, focus);
  assert.equal(
    present(next).rows.some((row) => row.title === "noise"),
    false,
  );
  const expired = ingestWire(next, {
    source: "__pavlus_agent__",
    batch: extra.slice(30),
  });
  assert.equal(expired.isolated, undefined);
  assert.equal(expired.follow, true);
  assert.match(expired.notice, /left the recording/);
});

test("isolated test captures the local handler and masks sensitive fields before generation", () => {
  const record = sample();
  const first = record.steps[0];
  const draft = testDraft(
    record,
    isolate(causeIndex(record), first.effects[0].uid),
  );
  assert.equal(draft.path, "board.card.7");
  const { source, filename } = generateTest(record, draft, "title,payload");
  assert.equal(filename, "pavlus-board-card-7-save.test.ts");
  assert.match(source, /toHandler\(new subject\(\)\)/);
  assert.match(source, /"onSuccess": "saved"/);
  assert.match(source, /"title": "\[redacted\]"/);
  assert.doesNotMatch(source, /Sketch|board.card.7.saved|createApp|fetch\(/);
  assert.throws(
    () =>
      generateTest(record, { ...draft, symbol: "Card; alert(1)" }, maskKeys),
    /relative module/,
  );
  assert.throws(
    () =>
      generateTest(
        record,
        { ...draft, module: "https:\/\/example.org\/app.ts" },
        maskKeys,
      ),
    /relative module/,
  );
});

test("test generator rejects incomplete calls and escapes recorded source strings", () => {
  const record = sample();
  const step = record.steps[0];
  const isolation = isolate(causeIndex(record), messageKey(step));
  const draft = testDraft(record, isolation);
  const local = step.visits?.find(
    (v) => v.path === draft.path && v.kind === "in",
  );
  assert.ok(local?.kind === "in");
  local.state = { title: '"\n});\nthrow Error("x")' };
  const { source } = generateTest(
    record,
    { ...draft, symbol: "card", kind: "handler" },
    maskKeys,
  );
  assert.ok(source.includes("toHandler(subject)"));
  assert.ok(!source.includes('\nthrow Error("x")'));
  local.state = { "(value)": "too big to display" };
  assert.throws(() => generateTest(record, draft, maskKeys), /incomplete data/);
  step.visits?.push(local);
  assert.throws(() => testDraft(record, isolation), /one complete/);
});
