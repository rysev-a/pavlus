// @vitest-environment jsdom
import { expect, test } from "vitest";
import {
  createApp,
  type Message,
  type Effect,
  type StepTrace,
} from "../../core/mod.ts";
import { compileToView } from "../../compiler/mod.ts";
import { renderToString } from "../../ssr/mod.ts";
import { DomPlugin } from "./mod.ts";

for (const hydrate of [false, true])
  test(`listener provenance after ${hydrate ? "hydration" : "mount"}, replacement and disposal`, () => {
    const dom = new DomPlugin();
    const root = document.createElement("section");
    document.body.append(root);
    const view = compileToView(`button#edit(@click=edit(n))
  span#icon Open`);
    const original = { n: 7 };
    const changed = { n: 8 };
    if (hydrate) root.innerHTML = renderToString(view, original);
    const ssr = root.querySelector("button");
    const messages: Message[] = [],
      traces: StepTrace[] = [];
    const app = createApp({
      init: { id: "init" },
      getState: () => original,
      plugins: { dom },
      app: (m: Message) => {
        messages.push(m);
        if (m.id === "init")
          return [DomPlugin.mount(root, view, { onMounted: "mounted" })];
        if (m.id === "replace")
          return [DomPlugin.update(view.diff(original, changed))];
        return [];
      },
      onStep: Object.assign(
        (_m: Message, _e: Effect[], t?: StepTrace) => traces.push(t!),
        { trace: true },
      ),
    });
    const button = root.querySelector("button")!;
    if (hydrate) expect(button).toBe(ssr);
    expect(traces[1].cause).toEqual({ plugin: "dom", seq: 1, index: 0 });
    root.querySelector("span")!.click();
    expect(traces[2].cause).toBeUndefined();
    expect(traces[2].event).toMatchObject({
      type: "click",
      plugin: "dom",
      registeredBy: { seq: 1, index: 0 },
      detail: { trusted: false },
    });
    expect(traces[2].event?.detail?.target).toMatch(/^span#icon/);
    expect(traces[2].event?.detail?.listener).toMatch(/^button#edit/);
    expect(messages[2].event).toEqual({ type: "click" });
    expect(messages[2]).not.toHaveProperty("trace");
    app.dispatch({ id: "replace" });
    button.click();
    expect(messages.at(-1)).toMatchObject({ id: "edit", payload: 8 });
    expect(traces.at(-1)?.event?.registeredBy?.seq).toBe(4);
    expect(dom.inspectElement(button)).toMatchObject({
      createdBy: { seq: 1 },
      updatedBy: { seq: 4 },
      listeners: [{ registeredBy: { seq: 4 }, message: "edit" }],
    });
    app.dispose();
    button.click();
    expect(messages).toHaveLength(5);
    expect(dom.inspectElement(button)).toBeUndefined();
    root.remove();
  });

test("an explicit commit owns its listener and links back to the store reply", () => {
  const root = document.createElement("section");
  document.body.append(root);
  const traces: StepTrace[] = [];
  let state = { visible: false };
  const view = compileToView(`div
  if visible
    button(@click=open) Open`);
  const store = {
    getState: () => state,
    handle(_: Effect, dispatch: (m: Message) => void) {
      state = { visible: true };
      dispatch({ id: "paint" });
    },
  };
  const app = createApp({
    init: { id: "init" },
    plugins: { state: store, dom: new DomPlugin() },
    app: (m: Message) =>
      m.id === "init"
        ? [DomPlugin.mount(root, view)]
        : m.id === "show"
          ? [{ plugin: "state", type: "set" }]
          : m.id === "paint"
            ? [DomPlugin.commit()]
            : [],
    onStep: Object.assign(
      (_m: Message, _e: Effect[], t?: StepTrace) => traces.push(t!),
      { trace: true },
    ),
  });
  app.dispatch({ id: "show" });
  root.querySelector("button")!.click();
  expect(traces[2].cause).toEqual({ seq: 2, index: 0, plugin: "state" });
  expect(traces.at(-1)?.event?.registeredBy).toEqual({
    seq: 3,
    index: 0,
    plugin: "dom",
  });
  app.dispose();
  root.remove();
});
