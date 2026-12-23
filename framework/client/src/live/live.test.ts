// @vitest-environment jsdom
import { startLive } from "./mod.ts";
import { expect, test, vi } from "vitest";
import { compileToView } from "../compiler/mod.ts";
import { toHtml } from "../runtime/vnode.ts";
import { livePatches } from "../ssr/mod.ts";
import { applyBlock } from "./patch.ts";

test("server patches keep moved elements and update text, attributes, and event payloads", () => {
  const view = compileToView(`section
  if show
    for p in rows key p.id
      button(@click=open(p.name) class:marked=p.active) ({p.name})
`);
  document.body.innerHTML = '<main id="root"></main>';
  const slot = "root";
  const first = { id: 1, name: "", active: false };
  const last = { id: "x--><script>1</script>", name: "Y" };
  const before = { show: true, rows: [first, { id: 2, name: "B" }, last] };
  const next = {
    show: true,
    rows: [
      last,
      { ...first, name: "<em>hi</em>", active: true },
      { id: 4, name: "new" },
    ],
  };
  applyBlock({ slot, html: toHtml(view.render(before), { live: true }) });
  const nodes = document.querySelectorAll("button");
  expect(nodes[0].textContent).toBe("()");
  expect(document.querySelector("script")).toBeNull();
  applyBlock({ slot, patches: livePatches(view.diff(before, next)) });
  const now = document.querySelectorAll("button");
  expect(now).toHaveLength(3);
  expect(now[0]).toBe(nodes[2]);
  expect(now[1]).toBe(nodes[0]);
  expect(now[1].textContent).toBe("(<em>hi</em>)");
  expect(now[1].className).toBe("marked");
  expect(JSON.parse(now[1].dataset.pvClick!)).toEqual(["open", "<em>hi</em>"]);
  expect(now[1].querySelector("em")).toBeNull();
  expect(now[2].textContent).toBe("(new)");
  applyBlock({
    slot,
    patches: livePatches(view.diff(next, { show: false, rows: [] })),
  });
  expect(document.querySelector("button")).toBeNull();
});

test("late imports stay inert after navigation, then activate once on a later visit", async () => {
  vi.stubGlobal(
    "WebSocket",
    class {
      send() {}
      close() {}
    },
  );
  const calls: string[] = [];
  const module = {
    default: () => ({
      init() {
        calls.push("init");
      },
      handle() {
        calls.push("paint");
      },
      dispose() {
        calls.push("dispose");
      },
    }),
  };
  let finish!: (value: typeof module) => void;
  const viewer = vi.fn(
    () =>
      new Promise<typeof module>((resolve) => {
        finish = resolve;
      }),
  );
  const app = startLive({ viewer });
  const visit = (plugins: string[]) =>
    app.dispatch({
      id: "receive",
      payload: { blocks: [], ready: true, plugins },
    });
  try {
    visit(["viewer"]);
    document.body.innerHTML = '<a href="/elsewhere">Leave</a>';
    document.querySelector("a")!.click();
    finish(module);
    await Promise.resolve();
    expect(calls).toEqual([]);
    visit([]);
    visit(["viewer"]);
    await Promise.resolve();
    expect(calls).toEqual(["init", "paint"]);
    visit([]);
    expect(calls).toEqual(["init", "paint", "dispose"]);
    visit(["viewer"]);
    visit([]);
    await Promise.resolve();
    expect(viewer).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["init", "paint", "dispose"]);
  } finally {
    app.dispose();
    vi.unstubAllGlobals();
  }
});

test("live exclusive lists fill, append, move to end and clear via the parent", () => {
  const view = compileToView(
    "ul\n  for row in rows key row.id\n    li {row.name}",
  );
  const slot = "owned-list";
  document.body.innerHTML = '<main id="owned-list"></main>';
  let state = { rows: [] as { id: number; name: string }[] };
  applyBlock({ slot, html: toHtml(view.render(state), { live: true }) });
  const ul = document.querySelector("ul")!;
  function update(ids: number[]) {
    const next = { rows: ids.map((id) => ({ id, name: String(id) })) };
    applyBlock({ slot, patches: livePatches(view.diff(state, next)) });
    state = next;
    expect(ul.textContent).toBe(ids.join(""));
    expect(ul.childNodes.length).toBe(ids.length);
  }
  update([1, 2, 3]);
  const first = ul.firstChild;
  update([1, 2, 3, 4]);
  update([2, 3, 4, 1]);
  expect(ul.lastChild).toBe(first);
  update([]);
  update([7]);
});
