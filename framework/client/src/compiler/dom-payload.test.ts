// @vitest-environment jsdom
import { expect, test } from "vitest";
import type { TextValue } from "../template/contracts.ts";
import { mountView } from "../testing/mod.ts";
import { compileToView } from "./mod.ts";

test("text interpolation formats primitives while event payloads keep object identity across a diff", () => {
  type User = { someData: TextValue; id: number };
  const view = compileToView<{ user: User }>(
    "div(@click=edit(user)) {user.someData}",
  );
  const user = { someData: 42, id: 1 };
  const dom = mountView(view, { user });
  try {
    const button = dom.root.querySelector("div")!;
    expect(button.textContent).toBe("42");
    button.click();
    expect(dom.messages[0]).toMatchObject({
      id: "edit",
      event: { type: "click" },
    });
    expect(dom.messages[0].payload).toBe(user);
    const next = { ...user, id: 2 };
    dom.set({ user: next });
    button.click();
    expect(dom.messages[1].payload).toBe(next);
    for (const someData of [true, false, null, undefined, "Ada"]) {
      dom.set({ user: { ...user, someData } });
      expect(button.textContent).toBe(someData ? String(someData) : "");
    }
  } finally {
    dom.unmount();
  }
});

test("input and change carry a snapshot separately from the template argument", () => {
  const view = compileToView(`input(@input=field(user))
select(@change=field(user.id))
  option(value="7") Ada`);
  const user = { id: 7 };
  const dom = mountView(view, { user });
  try {
    const input = dom.root.querySelector("input")!;
    input.value = "Ada";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    dom.root
      .querySelector("select")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    expect(dom.messages[0].payload).toBe(user);
    expect(dom.messages).toMatchObject([
      { id: "field", event: { type: "input", value: "Ada" } },
      { id: "field", event: { type: "change", value: "7" }, payload: 7 },
    ]);
  } finally {
    dom.unmount();
  }
});
