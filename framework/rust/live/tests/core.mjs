import assert from "node:assert/strict";
import test from "node:test";
import createApp from "../browser/core.js";
import store from "../browser/store.js";
import session from "../browser/session.js";
import lazyModules from "../browser/modules.js";

test("the bare core runs a function and one plugin, finishing each batch before a reply", () => {
  const calls = [];
  const app = createApp(({ id }) =>
    (id === "start" ? ["first", "second"] : [id]).map((type) => ({ plugin: "log", type })),
  );
  let reply;
  const remove = app.use({
    name: "log",
    init({ dispatch }) {
      reply = dispatch;
    },
    handle({ type }, context) {
      calls.push([type, context]);
      if (type === "first") reply({ id: "third" });
    },
    dispose() {
      calls.push("removed");
    },
  });
  assert.throws(() => app.use({ name: "log" }), /Duplicate/);
  app.dispatch({ id: "start" }, 7);
  remove();
  remove();
  reply({ id: "stale" });
  assert.deepEqual(calls, [["first", 7], ["second", 7], ["third", undefined], "removed"]);
  assert.throws(() => app.dispatch({ id: "missing" }), /Inactive plugin: log/);
});

test("failed initialization and failed batches leave the core reusable", () => {
  const app = createApp(({ id }) => [{ plugin: "x", type: id }]);
  assert.throws(
    () =>
      app.use({
        name: "x",
        init() {
          throw Error("setup");
        },
      }),
    /setup/,
  );
  const calls = [];
  let reply;
  app.use({
    name: "x",
    init({ dispatch }) {
      reply = dispatch;
    },
    handle({ type }) {
      if (type === "fail") {
        reply({ id: "discard" });
        throw Error("failure");
      }
      calls.push(type);
    },
  });
  assert.throws(() => app.dispatch({ id: "fail" }), /failure/);
  app.dispatch({ id: "retry" });
  assert.deepEqual(calls, ["retry"]);
});

test("the store applies immutable edits, retains unchanged rows and resets on reconnect", () => {
  const initial = Object.freeze({ ids: Object.freeze([1, 2]), old: true, keep: [9] });
  const updates = [];
  const model = store(initial);
  const app = createApp((message) => {
    if (message.id === "apply") return [{ plugin: "store", type: "apply", ...message }];
    updates.push(message);
    return [];
  });
  app.use(model);
  app.dispatch({ id: "apply", changes: null });
  assert.equal(updates[0].id, "store.updated");
  assert.equal(updates[0].previous, initial);
  assert.equal(updates[0].next, initial);
  app.dispatch({
    id: "apply",
    changes: {
      set: { n: 2 },
      remove: ["old"],
      splice: [
        ["ids", 1, 1, [3]],
        ["ids", 2, 0, [4]],
      ],
    },
  });
  const edited = model.getState();
  assert.equal(edited.keep, initial.keep);
  assert.deepEqual(edited, { ids: [1, 3, 4], n: 2, keep: [9] });
  assert.equal(updates[1].previous, initial);
  assert.equal(updates[1].next, edited);
  app.dispatch({ id: "apply", reset: true, changes: { set: { ids: [] }, remove: [], splice: [] } });
  assert.deepEqual(model.getState(), { ids: [] });
  assert.equal(updates[2].previous, edited);
});

test("a session renders through an ordinary effect and scopes plugins to each screen", () => {
  const calls = [];
  let ctx;
  const home = { app: "home.js", view: "home", plugins: ["store.js", "dom.js"], local: [] };
  const editor = { app: "edit.js", view: "edit", plugins: home.plugins, local: ["input.js"] };
  const modules = new Map([
    ["core.js", createApp],
    ["store.js", store],
    ["home.js", () => []],
    [
      "edit.js",
      (msg, model) => {
        if (msg.id === "paint") calls.push("paint");
        return msg.id === "submit" ? [{ plugin: "input", id: model.id }] : [];
      },
    ],
    ["home", "home view"],
    ["edit", "edit view"],
    [
      "dom.js",
      () => ({
        name: "dom",
        init(c) {
          ctx = c;
        },
        handle({ type, view, previous, next }) {
          ctx.beforeRender(previous, next);
          calls.push([type, view, previous.id, next.id]);
        },
      }),
    ],
    [
      "input.js",
      () => ({
        name: "input",
        init({ signal }) {
          calls.push("start");
          signal.addEventListener("abort", () => calls.push("aborted"));
        },
        handle({ id }) {
          calls.push(id);
        },
        before() {
          calls.push("before");
        },
        paint() {
          calls.push("after");
        },
        dispose() {
          calls.push("disposed");
        },
      }),
    ],
  ]);
  const client = session({ state: { id: 1 }, modules });
  client.receive({ nav: 0, screen: home });
  client.receive({ nav: 0, screen: editor, changes: { set: { id: 2 }, remove: [], splice: [] } });
  ctx.dispatch({ id: "submit" });
  client.disconnect();
  ctx.dispatch({ id: "submit" });
  client.receive({ nav: 0, screen: editor });
  client.receive({ nav: 0, screen: home });
  ctx.dispatch({ id: "submit" });
  assert.deepEqual(calls, [
    ["render", "home view", 1, 1],
    "start",
    "before",
    ["render", "edit view", 1, 2],
    "after",
    "paint",
    2,
    "aborted",
    "disposed",
    "start",
    "before",
    ["render", "edit view", 2, 2],
    "after",
    "paint",
    "aborted",
    "disposed",
    ["render", "home view", 2, 2],
  ]);
});

test("nested modules cancel pending loads and keep plugin lifetimes separate from cached code", () => {
  const calls = [],
    tickets = [],
    callbacks = [];
  let root, stale;
  const load = (name) => ({
    plugin: "modules",
    type: "load",
    name,
    onSuccess: "ready",
    onError: "failed",
  });
  const screen = {
    app: "main",
    view: "view",
    plugins: ["store.js", "dom.js"],
    local: ["modules.js"],
  };
  const modules = new Map([
    ["core.js", createApp],
    ["store.js", store],
    ["modules.js", lazyModules],
    [
      "dom.js",
      () => ({
        name: "dom",
        init(ctx) {
          root = ctx;
        },
        handle() {},
      }),
    ],
    [
      "main",
      (message, state, children) => {
        switch (message.id) {
          case "open":
            return [load("admin")];
          case "leave":
            return [{ plugin: "modules", type: "unload", name: "admin" }];
          case "ready":
            stale = children.admin;
            return children.admin({ id: "enter" }, state.admin);
          case "failed":
            calls.push("failed");
            return [];
          case "admin.ready":
            return children.admin({ id: "ready" }, state.admin);
          case "admin.users.change":
            calls.push("change");
            return [];
          default:
            return [];
        }
      },
    ],
    [
      "admin",
      (message, state, children) =>
        message.id === "enter" ? [load("users")] : children.users({ id: "paint" }, state.users),
    ],
    ["users", (_, state) => [{ plugin: "panel", type: "show", text: state.title }]],
    [
      "panel",
      () => ({
        name: "panel",
        init(ctx) {
          callbacks.push(ctx);
        },
        handle(effect) {
          calls.push(effect.text);
        },
        dispose() {
          calls.push("dispose");
        },
      }),
    ],
  ]);
  const live = session({
    state: { admin: { users: { title: "Ada" } } },
    modules,
    send: (msg) => tickets.push(msg),
  });
  const finish = (i, app) =>
    live.receive({ nav: 0, ticket: tickets[i].ticket, child: app && { app, plugins: ["panel"] } });
  live.receive({ nav: 0, screen });
  root.dispatch({ id: "open" });
  root.dispatch({ id: "open" });
  assert.equal(tickets.length, 1);
  finish(0, null);
  assert.deepEqual(calls, ["failed"]);
  root.dispatch({ id: "open" });
  finish(1, "admin");
  assert.equal(tickets[2].name, "admin.users");
  root.dispatch({ id: "leave" });
  assert.deepEqual(stale({ id: "enter" }), []);
  assert.equal(callbacks[0].signal.aborted, true);
  root.dispatch({ id: "open" });
  finish(3, "admin");
  finish(2, "users"); // delayed response for the first parent
  assert.deepEqual(calls, ["failed", "dispose"]);
  finish(4, "users");
  assert.deepEqual(calls, ["failed", "dispose", "Ada"]);
  const users = callbacks.at(-1);
  users.dispatch({ id: "change" });
  root.dispatch({ id: "leave" });
  users.dispatch({ id: "change" });
  users.send({ id: "stale" });
  assert.equal(users.signal.aborted, true);
  assert.deepEqual(calls, ["failed", "dispose", "Ada", "change", "dispose", "dispose"]);
  assert.equal(tickets.length, 5);
});
