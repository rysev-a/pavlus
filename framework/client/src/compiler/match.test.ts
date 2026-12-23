// @vitest-environment jsdom
import { expect, test } from "vitest";
import { renderToString } from "../ssr/mod.ts";
import { mountView } from "../testing/mod.ts";
import { compileToView, compileTemplate, templateTypes } from "./mod.ts";
import roles from "./__fixtures__/match.pavlus?raw";

test("match selects the first equal value and skips later case expressions", () => {
  const view = compileToView(roles);
  const admin = {
    user: { role: "admin" },
    get response(): never {
      throw Error("unreachable case");
    },
  };
  expect(renderToString(view, admin)).toContain(
    "<strong>Administrator</strong>",
  );
  for (const role of ["moderator", "customer"]) {
    const state = { user: { role }, response: { user_role: role } };
    expect(renderToString(view, state)).toContain("<span>");
  }
  expect(renderToString(view, { user: { role: "guest" } })).toContain(
    "Unknown role",
  );
});

test("changes to either side select the branch, changes inside it only patch text", () => {
  const view = compileToView(roles, {
    writeFields: ["user.role", "response.user_role", "response.name"],
  });
  const a = {
    user: { role: "guest" },
    response: { user_role: "viewer", name: "Ada" },
  };
  const b = { ...a, response: { ...a.response, user_role: "guest" } };
  const c = { ...b, response: { ...b.response, name: "Ben" } };
  const d = { ...c, user: { role: "customer" } };
  const host = mountView(view, a);
  for (const [prev, next, path, text] of [
    [a, b, "response.user_role", "Same role as Ada"],
    [b, c, "response.name", "Same role as Ben"],
    [c, d, "user.role", "Customer"],
  ] as const) {
    const patches = view.diff(prev, next, [{ type: "set", path }]);
    expect(patches).toEqual(view.diff(prev, next));
    expect(patches.map((p) => p.op)).toEqual(
      path === "response.name" ? ["text"] : ["clear", "insert"],
    );
    host.dom.update(host.root, patches);
    expect(host.root.textContent).toBe(text);
  }
  host.unmount();
  const { declaration: types, checks } = templateTypes(roles);
  expect(types).toContain('"role": unknown');
  expect(types).toContain('"user_role": unknown');
  expect(checks).toContainEqual({
    line: 8,
    code: "void state.response!.user_role;",
  });
});

test("the following sibling moves with the matched branch even when only the sibling is dirty", () => {
  const view = compileToView(
    `match status
  "busy"
    p Loading
    progress
  ready
    p Ready
footer {message}`,
    { writeFields: ["status", "ready", "message"] },
  );
  const a = { status: "busy", ready: "done", message: "one" };
  const b = { ...a, status: "done", message: "two" };
  const c = { ...b, message: "three" };
  const d = { ...c, status: "unknown", message: "four" };
  const host = mountView(view, a);
  const footer = host.root.querySelector("footer");
  for (const [prev, next, fields] of [
    [a, b, ["status", "message"]],
    [b, c, ["message"]],
    [c, d, ["status", "message"]],
  ] as const) {
    const patches = view.diff(
      prev,
      next,
      fields.map((path) => ({ type: "set", path })),
    );
    host.dom.update(host.root, patches);
    expect(host.root.querySelector("footer")).toBe(footer);
    expect(footer?.textContent).toBe(next.message);
  }
  host.unmount();
});

test("typed cases, a literal underscore and an optional fallback", () => {
  const view = compileToView(`match value
  1
    p number
  '1'
    p string
  false
    p boolean
  null
    p null
  "_"
    p literal
  "a // b" // comment
    p quoted`);
  const host = mountView(view, { value: 0 });
  expect(host.root.textContent).toBe("");
  for (const [value, text] of [
    [1, "number"],
    ["1", "string"],
    [false, "boolean"],
    [null, "null"],
    ["_", "literal"],
    ["a // b", "quoted"],
    [true, ""],
  ] as const) {
    host.set({ value });
    expect(host.root.textContent).toBe(text);
  }
  host.unmount();
});

test("nested matches in reordered rows keep following sibling positions and event payloads", () => {
  const view = compileToView(`section
  for user in users key user.id
    match user.role
      "admin"
        strong Admin
        match user.id
          selected
            b Selected
      _
        span {user.name}
    button(@click=pick(user.name)) {user.name}
  footer {total}`);
  const a = { id: 1, role: "admin", name: "A" };
  const b = { id: 2, role: "viewer", name: "B" };
  const host = mountView(view, { users: [a, b], selected: 1, total: 2 });
  const first = host.root.querySelector("button");
  host.set({
    users: [
      { ...b, role: "admin" },
      { ...a, role: "guest", name: "C" },
    ],
    selected: 2,
    total: 3,
  });
  expect(host.root.textContent).toBe("AdminSelectedBCC3");
  const button = host.root.querySelectorAll("button")[1];
  expect(button).toBe(first);
  button.click();
  expect(host.messages[0]).toMatchObject({ id: "pick", payload: "C" });
  host.unmount();
});

test.each([
  ["match", /value after match.*line 1/],
  ["match role\np end", /indented match case.*line 1/],
  ['match role\n  "admin"\n  _\n    p unknown', /indented case body.*line 2/],
  [
    'match role\n  _\n    p other\n  "admin"\n    p admin',
    /must be last.*line 4/,
  ],
  ["match role\n  _\n    p one\n  _\n    p two", /must be last.*line 4/],
  ['match role\n  "admin"\n    p ok\nelse\n  p no', /without matching.*line 4/],
  ["match role\n  isAdmin()\n    p no", /not allowed.*line 2/],
  ['match user.role === "admin"\n  _\n    p no', /not allowed.*line 1/],
])(
  "rejects malformed or computed matches at the source line: %s",
  (source, error) => {
    expect(() => compileTemplate(source)).toThrow(error);
  },
);
