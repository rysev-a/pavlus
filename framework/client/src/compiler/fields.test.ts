import { expect, test } from "vitest";
import { createApp } from "../core/mod.ts";
import {
  createStorePlugin,
  storeEffector as store,
  type StorePaint,
} from "../plugins/store/mod.ts";
import { compileToView } from "./mod.ts";
import { pavlus } from "../vite/mod.ts";

test("Vite links actual handler writes to each template variant, even when transforms are interleaved", () => {
  const plugin = pavlus({ applications: true });
  const ctx = {
    error(msg: string): never {
      throw Error(msg);
    },
  };
  const source = (field: string) => `
    import {compileApp} from "@pavlus/client";
    import {storeEffector as s} from "@pavlus/client/plugins/store";
    import view from "./shared.pavlus";
    compileApp({view,initial:{},handlers:{edit:()=>[s.set("${field}",1)]},render:["edit"]});
  `;
  const urls = ["user.name", "user.age"].map((field) => {
    const code = plugin.transform.call(ctx, source(field), "/src/app.ts")!.code;
    return code.match(/from "(\.\/shared\.pavlus[^"]*)"/)![1];
  });
  const template = "p {user.name}\np {user.age}";
  expect(urls[0]).not.toBe(urls[1]);
  const compiled = urls.map(
    (url) => plugin.transform.call(ctx, template, url)!.code,
  );
  expect(compiled[0]).toContain('"user.name":1');
  expect(compiled[1]).toContain('"user.age":1');
  expect(compiled[0]).toContain("bindingMask");
  expect(
    plugin.transform.call(ctx, template, "shared.pavlus")!.code,
  ).not.toContain("bindingMask");
});

test("specialized names skip sibling attributes, classes, handlers, text and unrelated roots", () => {
  const source = `div(title=user.bio class:on=user.active @click=select(user.id))
  span {user.name}
  span {user.bio}
  span {footer}`;
  const view = compileToView(source, {
    writeFields: ["user.name", "user.bio", "footer"],
  });
  const reads: string[] = [];
  const data = (name: string) => ({
    get footer() {
      reads.push("footer");
      return "end";
    },
    user: {
      name,
      get bio() {
        reads.push("bio");
        return "value";
      },
      get active() {
        reads.push("active");
        return true;
      },
      get id() {
        reads.push("id");
        return 2;
      },
    },
  });
  const prev = data("Ada"),
    next = data("Ben");
  const patches = view.diff(prev, next, [
    { type: "set", path: ["user", "name"] },
  ]);
  expect(reads).toEqual([]);
  expect(patches.map((p) => p.op)).toEqual(["text"]);
  expect(patches).toEqual(compileToView(source).diff(prev, next));
  expect(reads.length).toBeGreaterThan(0);
});

test("multi-writes, branch positions, indexed reads and fallbacks match snapshot order", () => {
  const source = `div
  if open
    p {user.name}
  button(title=user.bio @click=pick(user.name) class:on=user.active) {names[0]}
  p {user.name}`;
  const view = compileToView(source, {
    writeFields: ["open", "user.name", "user.bio", "names", "user"],
  });
  const full = compileToView(source);
  const a = {
    open: false,
    user: { name: "Ada", bio: "A", active: false },
    names: ["red", "green"],
    unused: 0,
  };
  const b = {
    ...a,
    open: true,
    names: ["green", "red"],
    user: { ...a.user, name: "Ben", bio: "B" },
  };
  const changes = ["open", "names", "user.name", "user.bio"].map((path) => ({
    type: "set" as const,
    path,
  }));
  expect(view.diff(a, b, changes)).toEqual(full.diff(a, b));
  expect(view.diff(b, a, changes)).toEqual(full.diff(b, a));
  expect(
    view.diff(a, b, [
      { type: "merge", path: "", keys: ["open", "names", "user"] },
    ]),
  ).toEqual(full.diff(a, b));
  const c = { ...a, user: { ...a.user, active: true } };
  for (const path of ["user", "user.active", ""])
    expect(view.diff(a, c, [{ type: "set", path }])).toEqual(full.diff(a, c));
  expect(view.diff(a, b)).toEqual(full.diff(a, b));
});

test("a draft reply covers nested writes and deleted fields, a merge covers all keys", () => {
  const initial = {
    user: { name: "Ada" },
    note: "before" as string | undefined,
    other: 0,
  };
  const source = "p {user.name}\np {note}\np {other}";
  const view = compileToView(source, {
    writeFields: ["user", "note", "other"],
  });
  const replies: StorePaint<typeof initial>[] = [];
  const app = createApp({
    plugins: { store: createStorePlugin(initial) },
    app: (m) => {
      if (m.id === "paint")
        replies.push(m.payload as StorePaint<typeof initial>);
      return [];
    },
  });
  app.perform(
    store.update<typeof initial>(
      (d) => {
        d.user.name = "Ben";
        delete d.note;
      },
      { onSuccess: "paint" },
    ),
  );
  app.perform(store.merge({ note: "after", other: 1 }, { onSuccess: "paint" }));
  expect(replies[0].changes).toMatchObject([
    { type: "update", keys: ["user", "note"] },
  ]);
  expect(replies[1].changes).toMatchObject([
    { type: "merge", keys: ["note", "other"] },
  ]);
  for (const { prev, next, changes } of replies)
    expect(view.diff(prev, next, changes)).toEqual(view.diff(prev, next));
});

test("an unknown or over-budget field still updates, and loop locals do not alias state roots", () => {
  const source = `div
  for user in users key user.id
    p {user.name} {label}
  p {user.name}`;
  const view = compileToView(source, {
    writeFields: [
      "label",
      ...Array.from({ length: 35 }, (_, i) => "f" + i),
      "user.name",
    ],
  });
  const a = {
    users: [{ name: "A", id: 1 }],
    user: { name: "B" },
    label: "old",
  };
  for (const [path, b] of [
    ["user.name", { ...a, user: { name: "C" } }],
    ["label", { ...a, label: "new" }],
  ] as const)
    expect(view.diff(a, b, [{ type: "set", path }])).toEqual(
      compileToView(source).diff(a, b),
    );
});

test("replacing a primitive on the way to a nested field also updates sibling bindings", () => {
  const view = compileToView("p {user.length}\np {user.name}", {
    writeFields: ["user.name"],
  });
  const prev = { user: "Ada" },
    next = { user: { name: "Ben" } };
  const patches = view.diff(prev, next, [{ type: "set", path: "user.name" }]);
  expect(patches).toEqual(view.diff(prev, next));
  expect(patches).toHaveLength(2);
});
