/**
 * Tests for the in-page debug agent. Runs with plain node (type stripping),
 * no browser needed:
 *
 *     node framework/debug-panel/agent/agent.test.ts
 */
import assert from "node:assert/strict";
import { changes } from "./state.ts";
import type { Children, Routing } from "@pavlus/client";
import { Component, createApp } from "@pavlus/client";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import {
  createPavlusDebug,
  type DebugHost,
  withDevTools,
} from "./pavlus-debug-agent.ts";

/** Minimal sync runner so the file works with plain `node file.ts`. */
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log("ok -", name);
  } catch (e) {
    console.error("FAIL -", name, e);
    process.exitCode = 1;
  }
}

/** Deterministic fake of the browser window. */
function fakeHost() {
  let t = 0;
  const posted: any[] = [];
  const listeners: ((ev: { data?: unknown }) => void)[] = [];
  const host: DebugHost = {
    performance: {
      now: () => t,
    },
    addEventListener: (_type, fn) => listeners.push(fn),
    postMessage: (data) => posted.push(data),
    setTimeout: (fn) => {
      fn();
      return 0;
    },
  };
  return {
    host,
    posted,
    tick: (ms: number) => {
      t += ms;
    },
    /** Deliver a window message event as the page would. */
    say: (data: unknown) => {
      for (const fn of listeners) fn({ data });
    },
    /** Flatten all batches into one event list. */
    events: () => posted.filter((m) => m.batch).flatMap((m) => m.batch),
    hello: () => posted.find((m) => m.type === "hello"),
  };
}

function setup() {
  const f = fakeHost();
  const store = createStorePlugin({ n: 0, items: ["a"] });
  const debug = createPavlusDebug({ name: "t" }, f.host);
  const plugins = {
    store,
    dom: {
      handle() {
        f.tick(5); // "the rerender took 5ms"
      },
    },
    http: {
      handle(e: any, ctx: any) {
        if (e.type === "request")
          ctx({ id: e.onSuccess, payload: { status: 200 } });
      },
    },
    debug: debug.plugin,
  };
  debug.watch(plugins);
  const app = createApp({
    app: (m: any) =>
      m.id === "go"
        ? [
            { plugin: "dom", type: "focus", selector: "#x" },
            {
              plugin: "http",
              type: "request",
              id: "r1",
              url: "/users",
              onSuccess: "ok",
              onError: "err",
            },
            { plugin: "store", type: "set", path: "n", value: 1 },
          ]
        : [],
    plugins,
    onStep: debug.onStep,
  });
  return { f, store, debug, app, plugins };
}

const stepOf = (f: ReturnType<typeof fakeHost>, id: string) =>
  f.events().find((e) => e.type === "step" && e.message.id === id)!;

test("messages, effects, durations, http wait and store history are recorded", () => {
  const { f, store, app, debug } = setup();
  app.dispatch({ id: "go" });

  // the "go" step: 3 effects, each with the plugin's handle duration
  const step = stepOf(f, "go");
  assert.equal(step.appId, debug.agent.id);
  assert.equal(step.effects.length, 3);
  assert.deepEqual(
    step.effects.map((e: any) => e.plugin),
    ["dom", "http", "store"],
  );
  assert.equal(step.effects[0].dur, 5);
  assert.deepEqual(step.effects[2].detail, { path: "n", value: 1 });
  assert.equal(step.effects[1].summary, "GET /users");

  // the answer message came back and got correlated with the request
  const ok = stepOf(f, "ok");
  assert.ok(ok);
  const wait = f.events().find((e) => e.type === "wait");
  assert.ok(wait, "wait event for the http round trip");
  assert.equal(wait.uid, step.effects[1].uid);
  assert.equal(typeof wait.ms, "number");

  // the sender: "go" came from the page, "ok" from the http plugin's handle
  assert.equal(step.from, undefined);
  assert.equal(stepOf(f, "ok").from, "http");

  // the store change produced a timeline entry naming its message…
  const hist = f.events().find((e) => e.type === "history+");
  assert.ok(hist);
  assert.deepEqual(hist.entries, [
    {
      seq: step.seq,
      time: hist.entries[0].time,
      type: "set",
      path: "n",
      value: 1,
      msgId: "go",
    },
  ]);
  // …and a state snapshot
  const state = f.events().find((e) => e.type === "state");
  assert.deepEqual(state.state, { n: 1, items: ["a"] });

  assert.equal(store.getState().n, 1);
});

test("hello replays the recording and answers with apps, state and history", () => {
  const { f, store, app, debug } = setup();
  app.dispatch({ id: "go" });
  const before = debug.agent.recorded();
  const id = debug.agent.id;

  f.say({ source: "__pavlus_agent_wrong__", cmd: "hello" }); // ignored
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  assert.deepEqual(hello.apps, [
    {
      id,
      name: "t",
      plugins: ["store", "dom", "http"],
      hasStore: true,
      components: [],
    },
  ]);
  assert.deepEqual(hello.state[id], { n: 1, items: ["a"] });
  assert.equal(hello.history[id].length, 1);
  assert.ok(hello.replay.length >= before, "replay carries the recording");
  assert.ok(hello.dropped === 0);
});

test("undo / redo / restoreTo update the inspected state and history", () => {
  const { f, store, app, debug } = setup();
  app.dispatch({ id: "go" }); // n: 0 → 1
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  f.posted.length = 0;

  // step back
  f.say({ source: "__pavlus_panel__", cmd: "undo", appId: debug.agent.id });
  assert.equal(store.getState().n, 0);
  const minus = f.events().find((e) => e.type === "history-");
  assert.ok(minus, "history shrank");

  // step forward again
  f.say({ source: "__pavlus_panel__", cmd: "redo", appId: debug.agent.id });
  assert.equal(store.getState().n, 1);
  const plus = f
    .events()
    .filter((e) => e.type === "history+")
    .pop();
  assert.equal(plus.entries[0].msgId, null, "redo is marked as panel-made");

  // a fresh app change invalidates the redo stack
  const { f: f2, store: store2, app: app2, debug: debug2 } = setup();
  app2.dispatch({ id: "go" }); // n → 1
  f2.say({ source: "__pavlus_panel__", cmd: "undo", appId: debug2.agent.id }); // n → 0
  assert.equal(store2.getState().n, 0);
  app2.dispatch({ id: "go" }); // app changes state again: n → 1
  f2.say({ source: "__pavlus_panel__", cmd: "redo", appId: debug2.agent.id });
  assert.equal(
    store2.getState().n,
    1,
    "stale redo must not reapply an old change twice",
  );
  assert.equal(store2.history.length, 1, "the stale redo was a no-op");

  // jump to a timestamp
  const { f: f3, store: store3, app: app3, debug: debug3 } = setup();
  app3.dispatch({ id: "go" });
  const stamp = store3.history[0].timestamp;
  f3.say({
    source: "__pavlus_panel__",
    cmd: "restoreTo",
    appId: debug3.agent.id,
    timestamp: stamp - 1,
  });
  assert.deepEqual(store3.getState(), { n: 0, items: ["a"] });
});

test("time travel requests the configured application reply once per change", () => {
  const f = fakeHost();
  const start = withDevTools(
    createApp,
    { enabled: true, onRestore: "restored" },
    f.host,
  );
  const store = createStorePlugin({ n: 0 });
  const messages: string[] = [];
  const app = start<{ n: number }>({
    plugins: { store },
    app(message, state) {
      messages.push(message.id + "@" + state.n);
      return message.id === "save"
        ? [
            {
              plugin: "store",
              type: "set",
              path: "n",
              value: 1,
              onSuccess: "saved",
            },
          ]
        : [];
    },
  });
  app.dispatch({ id: "save" });
  for (const cmd of ["undo", "undo", "redo", "restoreTo"])
    f.say({ source: "__pavlus_panel__", cmd, timestamp: 0 });
  assert.deepEqual(messages, [
    "save@0",
    "saved@1",
    "restored@0",
    "restored@1",
    "restored@0",
  ]);
  app.dispose();
});

test("the trace records one final snapshot per message including writes before failure", () => {
  const f = fakeHost();
  const start = withDevTools(
    createApp,
    { enabled: true, trackState: false },
    f.host,
  );
  const store = createStorePlugin({ n: 0 });
  const fail = {
    handle() {
      throw Error("offline");
    },
  };
  const app = start({
    plugins: { store, work: fail },
    app: () => [
      { plugin: "store", type: "set", path: "n", value: 1 },
      { plugin: "store", type: "set", path: "n", value: 2 },
      { plugin: "work", type: "send" },
    ],
  });
  assert.throws(() => app.dispatch({ id: "save" }), /offline/);
  assert.deepEqual(
    f
      .events()
      .filter((e) => e.type === "state")
      .map((e) => e.state),
    [{ n: 2 }],
  );
  app.dispose();
});

test("redo stack resets when the app makes its own store change", () => {
  const { f, store, app, debug } = setup();
  app.dispatch({ id: "go" }); // n → 1
  f.say({ source: "__pavlus_panel__", cmd: "undo", appId: debug.agent.id }); // n → 0
  app.dispatch({ id: "go" }); // app sets n → 1 again
  f.say({ source: "__pavlus_panel__", cmd: "redo", appId: debug.agent.id }); // stale
  assert.equal(store.getState().n, 1);
  assert.equal(store.history.length, 1, "stale redo recorded nothing");
});

test("an app without a store still reports messages and effects", () => {
  const f = fakeHost();
  const debug = createPavlusDebug({ name: "plain" }, f.host);
  const plugins = { dom: { handle() {} }, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({
    app: (m) =>
      m.id === "ping" ? [{ plugin: "dom", type: "blur", selector: "#a" }] : [],
    plugins,
    onStep: debug.onStep,
  });
  app.dispatch({ id: "ping" });
  const step = f.events().find((e) => e.type === "step");
  assert.ok(step, "the step was recorded");
  assert.equal(step.message.id, "ping");
  assert.equal(step.effects[0].summary, "#a");
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.equal(hello.apps[0].hasStore, false);
  assert.deepEqual(hello.history, {});
});

test("posted messages survive a structured clone (functions become markers)", () => {
  const f = fakeHost();
  const debug = createPavlusDebug({ name: "x" }, f.host);
  const plugins = { dom: { handle() {} }, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({
    // `view` is a compiled template function and `payload` comes from app
    // code — either used to make postMessage throw before the batch flushed.
    app: (m: any) =>
      m.id === "boot"
        ? [
            {
              plugin: "dom",
              type: "mount",
              target: "#app",
              view: function render() {},
              onMounted: "mounted",
            },
          ]
        : [],
    plugins,
    onStep: debug.onStep,
  });
  app.dispatch({ id: "boot", payload: { fn: () => {}, when: new Date(0) } });
  f.say({ source: "__pavlus_panel__", cmd: "hello" });

  // window.postMessage structured-clones every message it delivers; a
  // function left anywhere in one throws "Function object could not be
  // cloned".
  for (const msg of f.posted) structuredClone(msg);

  const step = f.events().find((e) => e.type === "step")!;
  assert.equal(step.effects[0].detail.view, "ƒ render()");
  assert.equal(step.effects[0].detail.onMounted, "mounted");
  assert.equal(step.message.payload.fn, "ƒ fn()");
  assert.ok(step.message.payload.when instanceof Date, "dates survive");
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  structuredClone(hello);
});

test("components of the app are reported as dotted paths", () => {
  const f = fakeHost();
  class Editor extends Component<any> {}
  class Users extends Component<any> {
    children: Children<any> = {
      editor: { component: new Editor(), tag: "ed" },
    };
  }
  class Settings extends Component<any> {}
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = { users: { component: new Users() } };
    routing: Routing<any> = {
      "/settings": { component: new Settings(), tag: "cfg" },
    };
  })();
  const debug = createPavlusDebug({ name: "tree", app: shell }, f.host);
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  assert.deepEqual(hello.apps[0].components, [
    "users",
    "users.editor",
    "settings",
  ]);
  // ChildSpec.tag wins over the component's own tag
  assert.deepEqual(hello.apps[0].tags, {
    "users.editor": "ed",
    settings: "cfg",
  });
});

test("keyed children report their state key path", () => {
  const f = fakeHost();
  class Row extends Component<any> {}
  class List extends Component<any> {
    children: Children<any> = {
      row: { component: new Row(), key: "row" },
    };
  }
  class Users extends Component<any> {
    children: Children<any> = {
      list: { component: new List(), key: "list" },
      bare: { component: new Row() }, // keyless: shares the parent's state
    };
  }
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = {
      users: { component: new Users(), key: "users" },
    };
    routing: Routing<any> = {
      "/list": { component: new List(), key: "routed" },
    };
  })();
  const debug = createPavlusDebug({ name: "keys", app: shell }, f.host);
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  assert.deepEqual(hello.apps[0].compKeys, {
    users: "users",
    "users.list": "users.list",
    // a keyless child has no entry of its own: it sees its parent's slice,
    // which the panel finds by walking up the path
    "users.list.row": "users.list.row",
    list: "routed",
    "list.row": "routed.row",
  });
});

test("an each child gets one component per live element", () => {
  const f = fakeHost();
  class Cell extends Component<any> {}
  class Row extends Component<any> {
    children: Children<any> = {
      cell: { component: new Cell(), key: "cell" },
    };
  }
  class List extends Component<any> {
    children: Children<any> = {
      row: { component: new Row(), each: "byId", tag: "user-row" },
    };
    add() {
      // rooted at the boundary: lands in state.list.byId.5
      return [
        { plugin: "store", type: "set", path: "byId.5", value: { id: 5 } },
      ];
    }
  }
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = {
      list: { component: new List(), key: "list" },
    };
  })();
  const store = createStorePlugin({
    list: { byId: { "7": { id: 7 }, "9": { id: 9 } } },
  });
  const debug = createPavlusDebug({ name: "each", app: shell }, f.host);
  const plugins = { store, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({ app: shell, plugins, onStep: debug.onStep });

  // the tree: the group node keeps the embed's name and tag, one instance
  // per element of the map — the paths the component trace reports — and
  // each instance's own children nest under its path
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  assert.deepEqual(hello.apps[0].components, [
    "list",
    "list.row",
    "list.row.7",
    "list.row.7.cell",
    "list.row.9",
    "list.row.9.cell",
  ]);
  assert.deepEqual(hello.apps[0].compKeys, {
    list: "list",
    "list.row.7": "list.byId.7",
    "list.row.7.cell": "list.byId.7.cell",
    "list.row.9": "list.byId.9",
    "list.row.9.cell": "list.byId.9.cell",
  });
  assert.deepEqual(hello.apps[0].tags, { "list.row": "user-row" });
  // the group node is marked, so the panel renders it as a node of its own
  assert.deepEqual(hello.apps[0].eachGroups, ["list.row"]);

  // a store write that changes the map ships the new list with the state
  app.dispatch({ id: "list.add" });
  const states = f.events().filter((e) => e.type === "state");
  const withComps = states.filter((e) => e.components);
  assert.ok(withComps.length, "a state event carried the component list");
  assert.ok(
    withComps[withComps.length - 1].components.includes("list.row.5"),
    "the new instance is there",
  );
});

test("a live list narrows an each child to the rendered keys", () => {
  const f = fakeHost();
  class Row extends Component<any> {}
  class List extends Component<any> {
    children: Children<any> = {
      row: {
        component: new Row(),
        each: "byId",
        // the page window: the map holds every loaded user
        live: (s: any) => s.window,
      },
    };
    turn() {
      return [{ plugin: "store", type: "set", path: "window", value: ["9"] }];
    }
  }
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = {
      list: { component: new List(), key: "list" },
    };
  })();
  const store = createStorePlugin({
    list: {
      byId: { "5": { id: 5 }, "7": { id: 7 }, "9": { id: 9 } },
      window: ["9", "7"],
    },
  });
  const debug = createPavlusDebug({ name: "window", app: shell }, f.host);
  const plugins = { store, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({ app: shell, plugins, onStep: debug.onStep });

  // only the window, in its order — user 5 is loaded but not rendered
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  assert.deepEqual(f.hello().apps[0].components, [
    "list",
    "list.row",
    "list.row.9",
    "list.row.7",
  ]);

  // the window turned: the shipped list follows
  app.dispatch({ id: "list.turn" });
  const withComps = f
    .events()
    .filter((e) => e.type === "state" && e.components);
  const comps = withComps[withComps.length - 1].components;
  assert.ok(comps.includes("list.row.9"), "the surviving row is there");
  assert.ok(!comps.includes("list.row.7"), "the turned-away row is gone");
});

test("a recursive component is marked as a cycle", () => {
  const f = fakeHost();
  // `node` embeds itself: a tree view, the classic cycle
  class Tree extends Component<any> {}
  const tree = new Tree();
  (tree as unknown as { children: Children<any> }).children = {
    node: { component: tree, tag: "node" },
  };
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = {
      tree: { component: tree, key: "tree" },
    };
  })();
  const debug = createPavlusDebug({ name: "cycle", app: shell }, f.host);
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.ok(hello, "hello was posted");
  // one repeat deep: the original, the repeat (marked), and a marker leaf
  assert.deepEqual(hello.apps[0].components, [
    "tree",
    "tree.node",
    "tree.node.node",
  ]);
  // every repeat points at its cycle's root — the first occurrence
  assert.deepEqual(hello.apps[0].cycles, {
    "tree.node": "tree",
    "tree.node.node": "tree",
  });
});

test("the component trace feeds comps and per-component io", () => {
  const f = fakeHost();
  class Users extends Component<any> {
    tag = "users-mod";
    load() {
      return [{ plugin: "dom", type: "focus", selector: "#u" }];
    }
  }
  const shell = new (class Shell extends Component<any> {
    children: Children<any> = { users: { component: new Users() } };
  })();
  const debug = createPavlusDebug({ name: "io", app: shell }, f.host);
  const plugins = { dom: { handle() {} }, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({ app: shell, plugins, onStep: debug.onStep });
  app.dispatch({ id: "users.load" });

  // the receive chain: the root (full id) and the child, deepest last
  const step = f.events().find((e) => e.type === "step")!;
  assert.deepEqual(step.comps, ["", "users"]);

  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  const hello = f.hello();
  assert.deepEqual(hello.apps[0].tags, { users: "users-mod" });

  // inputs are keyed by the full message id at every boundary; the child
  // heard the relative id, reported under the same full id
  assert.equal(
    hello.io[""].input.find((x: { id: string }) => x.id === "users.load").n,
    1,
  );
  assert.equal(
    hello.io["users"].input.find((x: { id: string }) => x.id === "users.load")
      .n,
    1,
  );
  // outputs: every boundary reports its subtree's effects, with a summary
  const out = hello.io["users"].output.find(
    (x: { id: string }) => x.id === "dom:focus",
  );
  assert.equal(out.n, 1);
  assert.equal(out.summary, '{"selector":"#u"}');
  assert.equal(
    hello.io[""].output.find((x: { id: string }) => x.id === "dom:focus").n,
    1,
  );
});

test("a function root reports itself as the root component", () => {
  const { f, app } = setup();
  app.dispatch({ id: "go" });
  assert.deepEqual(stepOf(f, "go").comps, [""]);
});

test("two agents isolate visits and exact causes even for identical out-of-order replies", () => {
  const f = fakeHost();
  const run = (name: string) => {
    const finish: (() => void)[] = [];
    class Root extends Component {
      children = {
        child: {
          component: (m: { id: string }) =>
            m.id === "start"
              ? [
                  {
                    plugin: "http",
                    type: "request",
                    id: "shared",
                    onSuccess: "done",
                  },
                ]
              : [],
        },
      };
    }
    const root = new Root();
    const debug = createPavlusDebug({ app: root, name }, f.host);
    const plugins = {
      debug: debug.plugin,
      http: {
        handle(e: any, c: any) {
          finish.push(() => c({ id: e.onSuccess }));
        },
      },
    };
    debug.watch(plugins);
    const app = createApp({ app: root, plugins, onStep: debug.onStep });
    return { app, finish };
  };
  const a = run("a"),
    b = run("b");
  a.app.dispatch({ id: "child.start" });
  b.app.dispatch({ id: "child.start" });
  a.app.dispatch({ id: "child.start" });
  a.finish[1]();
  b.finish[0]();
  a.finish[0]();
  const steps = f.events().filter((e) => e.type === "step");
  assert.deepEqual(
    steps.map((e) => e.cause),
    [undefined, undefined, undefined, "a:2:0", "b:1:0", "a:1:0"],
  );
  for (const s of steps) assert.deepEqual(s.comps, ["", "child"]);
  a.app.dispose();
  b.app.dispose();
});

test("normal onStep observers keep their existing two arguments and no metadata", () => {
  let args: unknown[] = [];
  const app = createApp({
    app: () => [],
    plugins: {},
    onStep: (...values) => {
      args = values;
    },
  });
  const message = { id: "plain" };
  app.dispatch(message);
  assert.deepEqual(args, [message, []]);
  app.dispose();
});

test("agent can send a circular plugin effect through a JSON port", () => {
  const f = fakeHost();
  const debug = createPavlusDebug({}, f.host);
  const data: any = { value: 3n };
  data.self = data;
  const plugins = { debug: debug.plugin, custom: { handle() {} } };
  debug.watch(plugins);
  const app = createApp({
    app: () => [{ plugin: "custom", type: "write", data }],
    plugins,
    onStep: debug.onStep,
  });
  app.dispatch({ id: "write" });
  assert.doesNotThrow(() => JSON.stringify(f.posted));
  assert.deepEqual(stepOf(f, "write").effects[0].detail.data, {
    value: "3",
    self: "(circular)",
  });
  app.dispose();
});
test("disposing a debug app detaches the agent and restores plugin handlers", () => {
  const f = fakeHost();
  const debug = createPavlusDebug({ name: "temporary" }, f.host);
  const handle = () => {};
  const dom = { handle };
  const plugins = { dom, debug: debug.plugin };
  debug.watch(plugins);
  const app = createApp({ app: () => [], plugins, onStep: debug.onStep });
  assert.notEqual(dom.handle, handle);
  app.dispose();
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  assert.equal(f.hello(), undefined);
  assert.equal(dom.handle, handle);
  assert.ok(
    !(globalThis as any).__pavlusDebug.some(
      (item: any) => item.id === debug.agent.id,
    ),
  );
});

test("a direct store write never takes the previous message as its cause", () => {
  const { app, f } = setup();
  app.dispatch({ id: "go" });
  app.perform({ plugin: "store", type: "set", path: "n", value: 2 });
  const change = f
    .events()
    .filter((e) => e.type === "history+")
    .at(-1).entries[0];
  assert.equal(change.msgId, null);
  assert.equal(change.seq, undefined);
  assert.equal(
    f
      .events()
      .filter((e) => e.type === "state")
      .at(-1).seq,
    undefined,
  );
  app.dispose();
});

test("a direct effect keeps its own identity without dispatching a synthetic message", () => {
  const { app, f } = setup();
  app.perform({ plugin: "http", type: "request", onSuccess: "direct.loaded" });
  const steps = f.events().filter((e) => e.type === "step");
  assert.equal(steps.length, 2);
  assert.equal(steps[0].direct, true);
  assert.equal(steps[1].message.id, "direct.loaded");
  assert.equal(steps[1].cause, steps[0].effects[0].uid);
  assert.equal(steps[1].seq, 1);
  app.dispose();
});

function mode<T>(name: string, run: () => T): T {
  const old = process.env.NODE_ENV;
  process.env.NODE_ENV = name;
  try {
    return run();
  } finally {
    if (old === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = old;
  }
}

test("development observes actual short-circuit reads and each successive store write", () =>
  mode("development", () => {
    const f = fakeHost();
    const debug = createPavlusDebug({}, f.host);
    const store = createStorePlugin({
      items: [{ name: "Kit" }],
      fallback: "untitled",
      title: "old",
    });
    const plugins = { store, debug: debug.plugin };
    debug.watch(plugins);
    const app = createApp<ReturnType<typeof store.getState>>({
      app: (_, s) => {
        const first = s.items[0].name || s.fallback;
        const write = {
          plugin: "store",
          type: "set",
          path: "title",
          value: first,
        };
        return [
          write,
          write,
          { ...write, value: "done" },
          { plugin: "store", type: "remove", path: "fallback" },
        ];
      },
      plugins,
      onStep: debug.onStep,
    });
    app.dispatch({ id: "save" });
    const step = stepOf(f, "save");
    assert.deepEqual(step.visits[0].reads.base, []);
    assert.deepEqual(step.visits[0].reads.rows, [
      { path: ["items"], value: "Array(1)" },
      { path: ["items", "0"], value: "{…}" },
      { path: ["items", "0", "name"], value: '"Kit"' },
    ]);
    assert.deepEqual(
      step.effects.map((e: any) => e.changes.rows),
      [
        [{ path: ["title"], before: '"old"', after: '"Kit"' }],
        [],
        [{ path: ["title"], before: '"Kit"', after: '"done"' }],
        [{ path: ["fallback"], before: '"untitled"', after: "(missing)" }],
      ],
    );
    app.perform({
      plugin: "store",
      type: "set",
      path: "extra",
      value: undefined,
    });
    assert.deepEqual(stepOf(f, "app.perform").effects[0].changes.rows, [
      { path: ["extra"], before: "(missing)", after: "undefined" },
    ]);
    app.dispose();
  }));

test("local reads stay on the child and writes retain the full store address", () =>
  mode("development", () => {
    const f = fakeHost();
    const debug = createPavlusDebug({}, f.host);
    const store = createStorePlugin({
      cards: { "7": { profile: { name: "Mira" }, done: false } },
    });
    const plugins = { store, debug: debug.plugin };
    debug.watch(plugins);
    class Root extends Component<any> {
      children = {
        card: {
          each: "cards",
          component: (_: unknown, s: any) => [
            {
              plugin: "store",
              type: "set",
              path: "done",
              value: !!s.profile.name,
            },
          ],
        },
      };
    }
    const app = createApp({ app: new Root(), plugins, onStep: debug.onStep });
    app.dispatch({ id: "card.7.save" });
    const step = stepOf(f, "card.7.save");
    const [parent, child] = step.visits;
    assert.equal(child.path, "card.7");
    assert.deepEqual(child.reads.base, ["cards", "7"]);
    assert.deepEqual(child.reads.rows.at(-1), {
      path: ["profile", "name"],
      value: '"Mira"',
    });
    assert.equal(JSON.stringify(parent.reads).includes("profile"), false);
    assert.deepEqual(step.effects[0].changes.rows, [
      { path: ["cards", "7", "done"], before: "false", after: "true" },
    ]);
    app.dispose();
  }));

test("panel time travel marks a gap in observed writes, including on reconnect", () =>
  mode("development", () => {
    const { f, app } = setup();
    app.dispatch({ id: "go" });
    assert.equal(stepOf(f, "go").stateEpoch, 0);
    f.say({ source: "__pavlus_panel__", cmd: "undo" });
    assert.equal(f.events().findLast((e) => e.type === "state").stateEpoch, 1);
    app.dispatch({ id: "check" });
    assert.equal(stepOf(f, "check").stateEpoch, 1);
    f.say({ source: "__pavlus_panel__", cmd: "hello" });
    assert.equal(f.hello().apps[0].stateEpoch, 1);
    app.dispose();
  }));

test("returned references remain plain, shared, and cloneable inside plugin payloads", () =>
  mode("development", () => {
    const f = fakeHost();
    const debug = createPavlusDebug({}, f.host);
    const branch = { field: "value" };
    const initial = { branch, date: new Date(0) };
    const plugins = {
      debug: debug.plugin,
      sink: {
        handle(e: any) {
          assert.equal(e.data[0].branch, branch);
          assert.equal(e.data[1], initial);
          assert.doesNotThrow(() => structuredClone(e));
        },
      },
    };
    debug.watch(plugins);
    const app = createApp<typeof initial>({
      getState: () => initial,
      app: (_, s) => {
        assert.equal(s.branch, s.branch);
        assert.equal(s.date.getTime(), 0);
        return [
          { plugin: "sink", type: "put", data: [{ branch: s.branch }, s] },
        ];
      },
      plugins,
      onStep: debug.onStep,
    });
    app.dispatch({ id: "post" });
    assert.deepEqual(
      stepOf(f, "post").visits[0].reads.rows.map((r: any) => r.path),
      [["branch"], ["date"]],
    );
    app.dispose();
  }));

test("production and development opt-out keep state identity and omit all observation data", () => {
  for (const [env, trackState] of [
    ["production", true],
    ["development", false],
  ] as const)
    mode(env, () => {
      const f = fakeHost();
      const debug = createPavlusDebug({ trackState }, f.host);
      const store = createStorePlugin({ n: 1 });
      const plugins = { store, debug: debug.plugin };
      debug.watch(plugins);
      assert.equal(debug.onStep.observeHandler, undefined);
      const app = createApp({
        app: (_, s) => {
          assert.equal(s, store.getState());
          return [{ plugin: "store", type: "set", path: "n", value: 2 }];
        },
        plugins,
        onStep: debug.onStep,
      });
      app.dispatch({ id: "write" });
      const step = stepOf(f, "write");
      f.say({ source: "__pavlus_panel__", cmd: "hello" });
      assert.ok(!("stateEpoch" in f.hello().apps[0]));
      assert.ok(f.events().every((e) => !("stateEpoch" in e)));
      assert.ok(!("reads" in step.visits[0]));
      assert.ok(!("changes" in step.effects[0]));
      app.dispose();
    });
});

test("observations are bounded and mark incomplete reads instead of pretending to have no reads", () =>
  mode("development", () => {
    const f = fakeHost();
    const debug = createPavlusDebug({}, f.host);
    const state = {
      list: Array.from({ length: 400 }, (_, i) => i),
      locked: Object.freeze({ row: { name: "Ada" } }),
    };
    const plugins = { store: createStorePlugin(state), debug: debug.plugin };
    debug.watch(plugins);
    const app = createApp<typeof state>({
      app: ({ id }, s) => {
        if (id === "locked") {
          assert.equal(s.locked.row.name, "Ada");
          return [];
        }
        return [
          {
            plugin: "store",
            type: "set",
            path: "list",
            value: s.list.map((n) => n + 1),
          },
        ];
      },
      plugins,
      onStep: debug.onStep,
    });
    app.dispatch({ id: "locked" });
    assert.equal(stepOf(f, "locked").visits[0].reads.limited, true);
    app.dispatch({ id: "many" });
    const step = stepOf(f, "many");
    const reads = step.visits[0].reads;
    assert.equal(reads.limited, true);
    assert.equal(reads.rows.length, 100);
    assert.equal(reads.rows.find((row: any) => row.path[1] === "0").value, "0");
    assert.equal(step.effects[0].changes.limited, true);
    assert.equal(step.effects[0].changes.rows.length, 100);
    app.dispose();
  }));

test("a lazy branch records which effect introduced and removed its fields", () => {
  const empty = { summary: null };
  const loaded = { summary: { products: 42 } };
  assert.deepEqual(changes(empty, loaded).rows, [
    { path: ["summary"], before: "null", after: "{…}" },
    { path: ["summary", "products"], before: "(missing)", after: "42" },
  ]);
  assert.deepEqual(changes(loaded, empty).rows.at(-1), {
    path: ["summary", "products"],
    before: "42",
    after: "(missing)",
  });
});

test("a late list edit skips unchanged items and reports nested additions and removals", () => {
  let inspected = false;
  const rows = Array.from({ length: 10000 }, () => ({ name: "Ada" }));
  Object.defineProperty(rows[0], "detail", {
    enumerable: true,
    get() {
      inspected = true;
    },
  });
  const next = rows.slice();
  next[9999] = { name: "Ben" };
  assert.deepEqual(
    changes({ rows, old: { id: 5 } }, { rows: next, added: { id: 6 } }),
    {
      rows: [
        { path: ["rows", "9999", "name"], before: '"Ada"', after: '"Ben"' },
        { path: ["old", "id"], before: "5", after: "(missing)" },
        { path: ["added", "id"], before: "(missing)", after: "6" },
      ],
    },
  );
  assert.equal(inspected, false);
  const a: any = {},
    b: any = {};
  a.self = a;
  b.self = b;
  assert.equal(changes(a, b).limited, true);
});

test("the disabled decorator returns the original factory and never starts an agent", () => {
  const f = fakeHost();
  mode("production", () => {
    assert.equal(withDevTools(createApp, {}, f.host), createApp);
  });
  mode("development", () => {
    assert.equal(
      withDevTools(createApp, { enabled: false }, f.host),
      createApp,
    );
  });
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  assert.equal(f.hello(), undefined);
});

test("DevTools decorates an app without changing its plugins or simple step callback", () =>
  mode("development", () => {
    const f = fakeHost();
    const start = withDevTools(createApp, { name: "counter" }, f.host);
    class Counter {
      #value = 0;
      getState() {
        return this.#value;
      }
      handle() {
        f.tick(3);
        this.#value++;
      }
    }
    const counter = Object.freeze(new Counter());
    const plugins = Object.freeze({ counter });
    const calls: unknown[][] = [];
    const app = start<number>({
      app: (_, state) => [{ plugin: "counter", type: "inc", previous: state }],
      plugins,
      onStep: (...args) => {
        calls.push(args);
      },
    });
    app.dispatch({ id: "go" });
    assert.equal(counter.getState(), 1);
    assert.equal(f.events().find((e) => e.type === "state")?.state, 1);
    assert.deepEqual(calls, [
      [{ id: "go" }, [{ plugin: "counter", type: "inc", previous: 0 }]],
    ]);
    const step = stepOf(f, "go");
    assert.equal(step.effects[0].dur, 3);
    assert.equal(step.visits[0].path, "");
    assert.equal(counter.handle, Counter.prototype.handle);
    app.dispose();
    f.say({ source: "__pavlus_panel__", cmd: "hello" });
    assert.equal(f.hello(), undefined);
  }));

test("a failed start leaves no development agent behind", () => {
  const f = fakeHost();
  const start = withDevTools(
    createApp,
    { enabled: true, name: "broken" },
    f.host,
  );
  assert.throws(
    () =>
      start({
        app: () => [],
        plugins: {
          broken: {
            init() {
              throw Error("failed init");
            },
            handle() {},
          },
        },
      }),
    /failed init/,
  );
  f.say({ source: "__pavlus_panel__", cmd: "hello" });
  assert.equal(f.hello(), undefined);
});
