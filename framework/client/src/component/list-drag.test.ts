// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createApp, type Message } from "../core/mod.ts";
import { compileToView } from "../compiler/mod.ts";
import { DomPlugin } from "../plugins/dom/mod.ts";
import {
  createStorePlugin,
  storeEffector as store,
  type StorePaint,
} from "../plugins/store/mod.ts";
import { namespace } from "./mod.ts";
import { withListDrag } from "./list-drag.ts";

const rows = [{ id: 0 }, { id: 1 }, { id: 2 }];
type State = { rows: typeof rows };
const payload = { fromKey: "0", toKey: "2" };

test("resolves current positions and bubbles one local write", () => {
  const list = withListDrag(
    (_: Message, _state: State) => [store.set("other", 1)],
    "rows",
    { message: "sort", onSuccess: "render" },
  );
  const app = namespace("board", list, { key: "board" });
  expect(
    app(
      { id: "board.sort", payload },
      { board: { rows: [{ id: 3 }, ...rows] } },
    ),
  ).toEqual([store.move("board.rows", 1, 3, { onSuccess: "board.render" })]);
  expect(list({ id: "sort", payload }, { rows: rows.slice(1) })).toEqual([]);
  expect(
    list({ id: "sort", payload: { ...payload, toKey: "0" } }, { rows }),
  ).toEqual([]);
  expect(list({ id: "sort" }, { rows })).toEqual([]);
  expect(list({ id: "other" }, { rows })).toEqual([store.set("other", 1)]);
});

function mount() {
  const host = document.body.appendChild(document.createElement("main"));
  const view = compileToView(`ol(@reorder=reorder)
  for row in rows key row.id
    li(draggable="true" data-drag-key=row.id)
      span {row.id}
      button(data-drag-step="up")
      button(data-drag-step="down")`);
  function dispatch(m: Message) {
    if (m.id !== "paint") return [];
    const { prev, next, changes } = m.payload as StorePaint<State>;
    return [DomPlugin.update(view.diff(prev, next, changes))];
  }
  const app = createApp<State>({
    mount: host,
    app: withListDrag({ view, dispatch }, "rows"),
    plugins: { dom: new DomPlugin(), store: createStorePlugin({ rows }) },
  });
  return { host, app, items: Array.from(host.querySelectorAll("li")) };
}
function fire(item: Element, type: string) {
  return item.dispatchEvent(
    new Event(type, { bubbles: true, cancelable: true }),
  );
}

test("drop and step buttons move existing nodes through the store", () => {
  const {
    host,
    app,
    items: [a, , c],
  } = mount();
  fire(a, "dragstart");
  expect(fire(c.firstElementChild!, "dragover")).toBe(false);
  expect(c.hasAttribute("data-drop-target")).toBe(true);
  fire(c, "drop");
  expect(host.textContent).toBe("120");
  expect(host.querySelector("li:last-child")).toBe(a);
  expect(host.querySelector("[data-drop-target],[data-dragging]")).toBeNull();
  const up = a.querySelector("button")!;
  up.click();
  expect(host.textContent).toBe("102");
  expect(document.activeElement).toBe(up);
  up.click();
  expect(host.textContent).toBe("012");
  expect(document.activeElement).toBe(a.lastElementChild);
  app.dispose();
  fire(a, "dragstart");
  expect(a.hasAttribute("data-dragging")).toBe(false);
  host.remove();
});

test("cancelled, foreign and stale drags cannot reorder another list", () => {
  const one = mount(),
    two = mount();
  const [a, b] = one.items;
  fire(a, "dragstart");
  fire(two.items[2], "drop");
  expect(two.host.textContent).toBe("012");
  fire(a, "dragend");
  fire(b, "drop");
  expect(one.host.textContent).toBe("012");
  fire(a, "dragstart");
  a.dataset.dragKey = "2";
  fire(b, "drop");
  expect(one.host.textContent).toBe("012");
  for (const { app, host } of [one, two]) {
    app.dispose();
    host.remove();
  }
});
