// @vitest-environment jsdom
import { renderToString } from "../ssr/mod.ts";
import { expect, test, vi } from "vitest";
import { createApp } from "../core/mod.ts";
import { namespace } from "../component/mod.ts";
import {
  applyChange,
  type StoreChange,
  createStorePlugin,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";
import { compileToView } from "./mod.ts";
import type { ViewChange } from "../runtime/vnode.ts";

const view = compileToView(
  "ul\n  for row in rows key row.id\n    li {row.name}",
);
const rows = Array.from({ length: 5 }, (_, id) => ({ id, name: String(id) }));
const prev = { rows };

test("structural writes preserve references, ignore invalid indices and undo exactly", () => {
  const plugin = createStorePlugin(prev);
  const replies: unknown[] = [];
  const app = createApp({
    plugins: { store: plugin },
    app: ({ id, payload }) => {
      if (id === "paint") {
        replies.push(payload);
        return [];
      }
      return [payload as StoreChange];
    },
  });
  const send = (change: StoreChange) =>
    app.dispatch({ id: "write", payload: { ...change, onSuccess: "paint" } });
  for (const change of [
    store.move("rows", 2, 2),
    store.move("rows", 0, 5),
    store.move("rows", -1, 1),
    store.insert("rows", 0.5, {}),
    store.insert("missing", 0, {}),
    store.insert("rows", 6, {}),
  ])
    send(change);
  expect(plugin.getState()).toBe(prev);
  expect(replies).toEqual([]);
  expect(plugin.history).toHaveLength(0);
  send(store.move("rows", 0, 4));
  expect(plugin.getState().rows[4]).toBe(rows[0]);
  send(store.insert("rows", 5, { id: 5, name: "new" }));
  send(store.remove("rows.0"));
  expect(plugin.getState().rows.map((r) => r.id)).toEqual([2, 3, 4, 0, 5]);
  expect(replies).toMatchObject([
    { changes: [{ type: "move", path: "rows", from: 0, to: 4 }] },
    { changes: [{ type: "insert", path: "rows", index: 5 }] },
    { changes: [{ type: "remove", path: "rows.0" }] },
  ]);
  app.dispatch({ id: "write", payload: store.undo(3) });
  expect(plugin.getState().rows).toBe(rows);
  app.dispose();
});

test("insertion, deletion and moves preserve actual DOM node identities at every position", () => {
  for (let i = 0; i <= rows.length; i++) {
    const actions: StoreChange[] = [
      store.insert("rows", i, { id: 9, name: "new" }),
    ];
    if (i < rows.length) {
      actions.push(store.remove(["rows", i]));
      for (let j = 0; j < rows.length; j++)
        if (i !== j) actions.push(store.move("rows", i, j));
    }
    for (const change of actions) {
      const next = applyChange(prev, change) as typeof prev;
      const root = document.createElement("main");
      const dom = new DomPlugin();
      const app = createApp({
        plugins: { dom, store: createStorePlugin(prev) },
        app: () => [DomPlugin.mount(root, view)],
      });
      app.dispatch({ id: "mount" });
      const original = [...root.querySelectorAll("li")];
      const patches = view.diff(prev, next, [change]);
      expect(patches.map((p) => p.op)).toEqual([change.type]);
      dom.update(undefined, patches);
      const nodes = [...root.querySelectorAll("li")];
      expect(nodes.map((n) => n.textContent)).toEqual(
        next.rows.map((r) => r.name),
      );
      next.rows.forEach((row, index) => {
        if (row.id !== 9) expect(nodes[index]).toBe(original[row.id]);
      });
      app.dispose();
    }
  }
});

test("moves and removals avoid scanning 10,000 keys", () => {
  let reads = 0;
  const source = {
    rows: Array.from({ length: 10000 }, (_, i) => ({
      get id() {
        reads++;
        return i;
      },
      name: String(i),
    })),
  };
  for (const op of [store.move("rows", 9999, 0), store.remove("rows.100")]) {
    const next = applyChange(source, op);
    reads = 0;
    expect(view.diff(source, next, [op])).toHaveLength(1);
    expect(reads).toBeLessThanOrEqual(3);
  }
});

test("a move followed by edits uses final indices for both moved and shifted rows", () => {
  for (const move of [store.move("rows", 4, 0), store.move("rows", 0, 4)]) {
    const edits = [
      store.set("rows.2.name", "shifted"),
      store.set(["rows", move.to, "name"], "moved"),
    ];
    const changes = [move, ...edits];
    const next = changes.reduce<unknown>(applyChange, prev);
    expect(view.diff(prev, next, changes)).toEqual(view.diff(prev, next));
  }
});

test("index bindings, mixed structural changes and duplicate inserts use reconciliation", () => {
  const list = compileToView(
    "for row, i in rows key row.id\n  p {i} {row.name}",
  );
  const op = store.move("rows", 4, 0);
  const next = applyChange(prev, op);
  expect(list.diff(prev, next, [op])).toEqual(list.diff(prev, next));
  const more = store.remove("rows.0");
  const last = applyChange(next, more);
  expect(view.diff(prev, last, [op, more])).toEqual(view.diff(prev, last));
  const dup = store.insert("rows", 1, rows[2]);
  expect(() => view.diff(prev, applyChange(prev, dup), [dup])).toThrow(
    /duplicate/i,
  );
});

test("a child receives hints relative to its own state", () => {
  const plugin = createStorePlugin({ panel: prev });
  let seen: ViewChange[] | undefined;
  const app = createApp({
    plugins: { store: plugin },
    app: namespace<{ panel: typeof prev }, typeof prev>(
      "panel",
      ({ id, payload }) => {
        if (id === "move")
          return [store.move("rows", 4, 0, { onSuccess: "paint" })];
        seen = (payload as { changes: ViewChange[] }).changes;
        return [];
      },
      { key: "panel" },
    ),
  });
  app.dispatch({ id: "panel.move" });
  expect(seen).toEqual([{ type: "move", path: "rows", from: 4, to: 0 }]);
  app.dispose();
});

test("hydrated exclusive rows have no anchors even across clear and refill", () => {
  const host = document.createElement("main");
  const dom = new DomPlugin();
  host.innerHTML = renderToString(view, prev);
  const original = host.querySelector("li");
  dom.bindState(() => prev);
  const ctx = () => {};
  dom.mount(host, view, { dispatch: ctx });
  expect(host.querySelector("li")).toBe(original);
  const ul = host.querySelector("ul")!;
  expect(ul.childNodes.length).toBe(rows.length);
  dom.update(host, view.diff(prev, { rows: [] }));
  expect(ul.childNodes.length).toBe(0);
  dom.update(host, view.diff({ rows: [] }, prev));
  expect(ul.childNodes.length).toBe(rows.length);
  expect(ul.textContent).toBe("01234");
  dom.unmount(host);
});

test("fixed siblings move as a range and dynamic endpoints keep anchors", () => {
  for (const [body, count] of [
    ["b {row.name}\n    i !", 2],
    ["if row.name\n      b {row.name}\n    i !", 5],
  ] as const) {
    const list = compileToView(
      "div\n  for row in rows key row.id\n    " + body,
    );
    const host = document.createElement("main");
    const dom = new DomPlugin();
    dom.mount(host, list, {
      state: prev,
    });
    const root = host.querySelector("div")!;
    expect(root.childNodes.length).toBe(rows.length * count);
    const first = root.querySelector("b");
    const next = { rows: [rows[4], rows[0]] };
    dom.update(host, list.diff(prev, next));
    expect(root.textContent).toBe("4!0!");
    expect(root.querySelectorAll("b")[1]).toBe(first);
    dom.unmount(host);
  }
});

test("whole-list fill and clear are single patches and release listeners and IDs", () => {
  const buttons = compileToView(
    "section\n  for row in rows key row.id\n    button(@click=choose(row.id)) {row.name}",
  );
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const empty = { rows: [] };
  const messages: unknown[] = [];
  const app = createApp({
    plugins: { dom, store: createStorePlugin(empty) },
    init: { id: "start" },
    app(message) {
      if (message.id === "start") return [DomPlugin.mount(host, buttons)];
      messages.push(message);
      return [];
    },
  });
  const parent = host.querySelector("section")!;
  const baseline = dom.stats();
  expect(parent.childNodes.length).toBe(0);
  const fill = buttons.diff(empty, prev);
  expect(fill).toMatchObject([{ op: "insert", parent: "0" }]);
  const clear = buttons.diff(prev, empty);
  expect(clear).toEqual([{ op: "clearChildren", at: [0], id: "0" }]);
  for (let pass = 0; pass < 2; pass++) {
    dom.update(host, fill);
    expect(dom.stats().listeners).toBe(rows.length);
    expect(parent.childNodes.length).toBe(rows.length);
    const old = parent.querySelector("button")!;
    old.click();
    expect(messages).toHaveLength(pass + 1);
    dom.update(host, clear);
    expect(parent.childNodes.length).toBe(0);
    expect(dom.stats()).toEqual(baseline);
    old.click();
    expect(messages).toHaveLength(pass + 1);
  }
  app.dispose();
});

test("nonexclusive loops keep their anchor and cannot clear siblings", () => {
  const mixed = compileToView(
    "div\n  b Header\n  for row in rows key row.id\n    i {row.name}\n  b Footer",
  );
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const empty = { rows: [] };
  dom.mount(host, mixed, {
    state: empty,
  });
  const footer = host.querySelector("b:last-child");
  const root = host.querySelector("div")!;
  expect(root.childNodes[1].nodeType).toBe(8);
  dom.update(host, mixed.diff(empty, prev));
  expect(root.textContent).toBe("Header01234Footer");
  dom.update(host, mixed.diff(prev, empty));
  expect(root.textContent).toBe("HeaderFooter");
  expect(root.lastChild).toBe(footer);
  dom.unmount(host);
});

test("parent targets are scoped for fill, move to end and clear", () => {
  const empty = { rows: [] };
  const moved = { rows: [...rows.slice(1), rows[0]] };
  const patches = [
    ...view.diff(empty, prev),
    ...view.diff(prev, moved),
    ...view.diff(moved, empty),
  ];
  const scoped = DomPlugin.scopePatches(patches, { ids: "child/" });
  expect(scoped).toMatchObject([
    { op: "insert", parent: "child/0" },
    { op: "move", parent: "child/0" },
    { op: "clearChildren", id: "child/0" },
  ]);
  expect(() => view.diff(empty, { rows: [rows[0], rows[0]] })).toThrow(
    /duplicate key/,
  );
  expect(() => view.diff({ rows: [rows[0], rows[0]] }, empty)).toThrow(
    /duplicate key/,
  );
});

test("contiguous additions batch before a survivor and at the end", () => {
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const initial = { rows: [rows[2]] };
  dom.mount(host, view, {
    state: initial,
  });
  const survivor = host.querySelector("li");
  const patches = view.diff(initial, prev);
  expect(patches).toMatchObject([
    { op: "insert", parent: "0" },
    { op: "insert", before: expect.any(String) },
  ]);
  dom.update(host, patches);
  expect(host.textContent).toBe("01234");
  expect(host.querySelectorAll("li")[2]).toBe(survivor);
  dom.unmount(host);
});

test.each([false, true])(
  "nested list lifetimes retire retained buttons even after key reuse (hydrate=%s)",
  (hydrate) => {
    const view = compileToView(
      "main\n  button(@click=root) Root\n  section\n    for group in groups key group.id\n      article\n        for item in group.items key item.id\n          div\n            button(@click=choose(item.name)) {item.name}",
    );
    const first = { id: "a#b", items: rows };
    const second = { id: "b", items: rows };
    const start = { groups: [first, second] };
    const inner = { groups: [{ ...first, items: [] }, second] };
    const empty = { groups: [] };
    const host = document.createElement("main");
    if (hydrate) host.innerHTML = renderToString(view, start);
    const original = host.querySelector("article button");
    const dom = new DomPlugin();
    const messages: unknown[] = [];
    const app = createApp({
      plugins: { dom, store: createStorePlugin(start) },
      onStep: Object.assign(() => {}, { trace: true }),
      init: { id: "init" },
      app(message) {
        if (message.id === "init") return [DomPlugin.mount(host, view)];
        messages.push(message.payload);
        return [];
      },
    });
    const button = () =>
      host.querySelector("article button") as HTMLButtonElement;
    const old = button();
    if (hydrate) expect(old).toBe(original);
    expect(dom.inspectElement(old)).toBeDefined();
    const off = vi.spyOn(old, "removeEventListener");
    old.click();
    dom.update(host, view.diff(start, inner));
    expect(off).not.toHaveBeenCalled();
    expect(dom.inspectElement(old)).toBeUndefined();
    expect(dom.stats().listeners).toBe(1 + rows.length);
    old.click();
    const sibling = button();
    sibling.click();
    expect(messages).toEqual(["0", "0"]);
    dom.update(host, view.diff(inner, start));
    const revived = button();
    const changed = {
      groups: [
        { ...first, items: [{ ...rows[0], name: "new" }, ...rows.slice(1)] },
        second,
      ],
    };
    dom.update(host, view.diff(start, changed));
    revived.click();
    expect(messages.at(-1)).toBe("new");
    dom.update(host, view.diff(changed, empty));
    expect(dom.stats().listeners).toBe(1);
    dom.update(host, view.diff(empty, start));
    for (const stale of [old, sibling, revived]) {
      expect(dom.inspectElement(stale)).toBeUndefined();
      host.append(stale);
      stale.click();
    }
    expect(messages).toHaveLength(3);
    const current = button();
    current.click();
    host.querySelector("button")!.click();
    expect(messages).toHaveLength(5);
    app.dispose();
    current.click();
    expect(messages).toHaveLength(5);
  },
);

test("conditional removal releases dynamically inserted descendants and nested lists", () => {
  const view = compileToView(
    "main\n  if visible\n    div\n      if ready\n        section\n          for row in rows key row.id\n            button(@click=choose(row.id)) {row.name}",
  );
  const hidden = { visible: false, ready: false, rows };
  const waiting = { ...hidden, visible: true };
  const shown = { ...waiting, ready: true };
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const clicked = vi.fn();
  const app = createApp({
    plugins: { dom, store: createStorePlugin(hidden) },
    init: { id: "init" },
    app(message) {
      if (message.id === "init") return [DomPlugin.mount(host, view)];
      clicked();
      return [];
    },
  });
  const baseline = dom.stats();
  dom.update(host, view.diff(hidden, waiting));
  dom.update(host, view.diff(waiting, shown));
  const old = host.querySelector("button")!;
  old.click();
  dom.update(host, view.diff(shown, hidden));
  expect(dom.stats()).toEqual(baseline);
  old.click();
  expect(clicked).toHaveBeenCalledTimes(1);
  app.dispose();
});

test("partial row removal releases only its own bindings and IDs", () => {
  const view = compileToView(
    "ul\n  for item in rows key item.id\n    li\n      div\n        button(@click=choose(item.name)) {item.name}",
  );
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const clicked = vi.fn();
  const app = createApp({
    getState: () => prev,
    plugins: { dom },
    init: { id: "init" },
    app(message) {
      if (message.id === "init") return [DomPlugin.mount(host, view)];
      clicked(message.payload);
      return [];
    },
  });
  const baseline = dom.stats();
  const [removed, live] = host.querySelectorAll("button");
  const next = { rows: rows.slice(1) };
  dom.update(host, view.diff(prev, next));
  expect(dom.stats().listeners).toBe(rows.length - 1);
  expect(dom.stats().nodes).toBeLessThan(baseline.nodes);
  dom.update(host, view.diff(next, prev));
  expect(dom.stats()).toEqual(baseline);
  removed.click();
  live.click();
  host.querySelector("button")!.click();
  expect(clicked.mock.calls).toEqual([["1"], ["0"]]);
  app.dispose();
});

test("prefixed component insert registers its list under the component scope", () => {
  const host = document.createElement("main");
  const dom = new DomPlugin();
  const child = compileToView(
    "if visible\n  ul\n    for row in rows key row.id\n      li {row.name}",
  );
  const hidden = { visible: false, rows };
  const full = { visible: true, rows };
  const empty = { visible: true, rows: [] };
  dom.mount(
    host,
    { ...child, render: (state) => child.render(state, "panel/") },
    {
      state: hidden,
    },
  );
  dom.update(
    host,
    DomPlugin.scopePatches(child.diff(hidden, full), { ids: "panel/" }),
  );
  const changed = {
    visible: true,
    rows: [{ ...rows[0], name: "Updated" }, ...rows.slice(1)],
  };
  dom.update(
    host,
    DomPlugin.scopePatches(child.diff(full, changed), { ids: "panel/" }),
  );
  expect(host.querySelector("li")!.textContent).toBe("Updated");
  dom.update(
    host,
    DomPlugin.scopePatches(child.diff(changed, empty), { ids: "panel/" }),
  );
  expect(host.querySelector("ul")!.childNodes).toHaveLength(0);
  dom.unmount(host);
});

test("production clear skips discarded keys and still patches siblings", () => {
  const view = compileToView(
    "ul\n  for item in rows key item.id\n    li {item.name}\np {status}",
    { production: true },
  );
  const discarded = {
    get id(): number {
      throw Error("read discarded key");
    },
  };
  const full = { rows: Array(100_000).fill(discarded), status: "Loaded" };
  const empty = { rows: [], status: "Empty" };
  for (const changes of [
    undefined,
    [
      { type: "set", path: "rows" },
      { type: "set", path: "status" },
    ] as const,
  ]) {
    expect(view.diff(full, empty, changes)).toEqual([
      { op: "clearChildren", at: [0], id: "0" },
      { op: "text", at: [1, 0], id: "5", text: "Empty" },
    ]);
  }
  expect(view.diff(empty, { ...empty, rows: [] })).toEqual([]);
});

test("development validates discarded keys and both modes reject duplicate new keys", () => {
  const source = "ul\n  for row in rows key row.id\n    li {row.name}";
  const duplicates = { rows: [rows[0], rows[0]] };
  const empty = { rows: [] };
  for (const production of [false, true]) {
    const view = compileToView(source, { production });
    expect(() => view.render(duplicates)).toThrow(/duplicate key/);
    expect(() => view.diff(empty, duplicates)).toThrow(/duplicate key/);
    if (!production)
      expect(() => view.diff(duplicates, empty)).toThrow(/duplicate key/);
  }
});

test("production clears nested exclusive loops and preserves mixed siblings", () => {
  const view = compileToView(
    "main\n  b Header\n  for group in groups key group.id\n    section\n      for row in group.rows key row.id\n        button(@click=choose(row.id)) {row.name}\n  b Footer",
    { production: true },
  );
  const full = {
    groups: [
      { id: 1, rows },
      { id: 2, rows },
    ],
  };
  const partial = { groups: [{ id: 1, rows: [] }, full.groups[1]] };
  const host = document.createElement("main");
  const dom = new DomPlugin();
  dom.mount(host, view, {
    state: full,
  });
  const patches = view.diff(full, partial);
  expect(patches).toMatchObject([{ op: "clearChildren" }]);
  dom.update(host, patches);
  expect(host.textContent).toBe("Header01234Footer");
  expect(dom.stats().listeners).toBe(rows.length);
  dom.update(host, view.diff(partial, { groups: [] }));
  expect(host.textContent).toBe("HeaderFooter");
  expect(dom.stats().listeners).toBe(0);
  dom.unmount(host);
});
