import { describe, expect, it } from "vitest";
import { app } from "../backend/app.ts";
import { Inventory } from "../frontend/app.ts";
import { createApp } from "@pavlus/client";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { draft } from "../frontend/editor.ts";
import { initial, productRow } from "../frontend/model.ts";
import type { Product } from "../models.ts";

const item: Product = {
  id: 5,
  name: "Display",
  stock: 8,
  category: "Displays",
  cents: 11999,
  location: "B-03",
};

describe("PostgreSQL request effects", () => {
  it("binds search and category parameters and asks for one extra row", () => {
    const [page] = app({
      id: "list",
      payload: {
        query: {
          limit: "1000",
          offset: "2000",
          status: "low",
          search: "Anna's camera",
          category: "Cameras",
        },
      },
    });
    expect(page).toMatchObject({
      plugin: "pg",
      params: [1001, 2000, "Cameras", "Anna's camera"],
      replyTo: "listed",
    });
    expect(page.sql).not.toContain("Anna's camera");
  });
  it.each([
    { limit: "10001" },
    { limit: "1.2" },
    { offset: "-1" },
    { status: "other" },
    { category: "Missing" },
    { search: ["a", "b"] },
  ])("rejects invalid filters %j", (query) => {
    expect(app({ id: "list", payload: { query } })[0]).toMatchObject({
      plugin: "http",
      status: 400,
    });
  });
  it.each([0, 2.4, -1000001, null, "10"])(
    "rejects invalid quantity %j",
    (delta) => {
      expect(
        app({
          id: "adjust",
          payload: { params: { id: "5" }, body: { delta, note: "shipment" } },
        })[0],
      ).toMatchObject({ status: 400 });
    },
  );
  it("rejects non-integer prices and normalizes product input", () => {
    expect(
      app({ id: "create", payload: { body: { ...item, cents: 1.5 } } })[0],
    ).toMatchObject({ status: 400 });
    expect(
      app({
        id: "create",
        payload: { body: { ...item, name: " Display ", location: "b-03" } },
      })[0],
    ).toMatchObject({
      params: [8, "Opening stock", "Display", "Displays", "B-03", 11999],
    });
  });
  it("reports a refused adjustment, a missing product and a database failure separately", () => {
    for (const [id, status] of [
      ["adjusted", 409],
      ["one", 404],
      ["failed", 503],
    ] as const)
      expect(app({ id, payload: { rows: [] } })[0]).toMatchObject({
        plugin: "http",
        status,
      });
  });
});

describe("inventory components", () => {
  const board = new Inventory();
  it("scopes an editor change and its success reply to the editor", () => {
    const state = { ...initial(), editor: { ...draft(item), open: true } };
    const [effect] = board.dispatch(
      {
        id: "editor.field",
        payload: "quantity",
        event: { type: "input", value: "7" },
      },
      state,
    );
    expect(effect).toMatchObject({
      plugin: "store",
      type: "update",
      path: ["editor"],
      onSuccess: "editor.changed.quantity",
    });
    const next = { ...state, editor: { ...state.editor, quantity: "7" } };
    const [paint] = board.dispatch(
      {
        id: "editor.changed.quantity",
        origin: "store",
        payload: { prev: state, next },
      },
      next,
    );
    expect(paint).toMatchObject({
      plugin: "dom",
      type: "update",
      patches: [{ op: "attr", name: "value", value: "7" }],
    });
  });
  it("specializes a scoped quantity reply and leaves other editor bindings untouched", () => {
    const state = {
      ...initial(),
      editor: { ...draft(item), open: true, error: "old" },
    };
    const store = createStorePlugin(state);
    let checked = false;
    const runtime = createApp({
      plugins: { store },
      app: (msg, current: typeof state) => {
        if (msg.id === "editor.field") return board.dispatch(msg, current);
        if (msg.id === "editor.changed.quantity") {
          const { prev, next, changes } =
            msg.payload as import("@pavlus/client/plugins/store").StorePaint<
              typeof state
            >;
          expect(changes).toEqual([
            { type: "update", path: ["editor"], keys: ["quantity", "error"] },
          ]);
          const plain = board.dispatch(
            { ...msg, payload: { prev, next } },
            current,
          );
          const guard = (snapshot: typeof state) => ({
            ...snapshot,
            editor: {
              ...snapshot.editor,
              get title(): string {
                throw Error("unrelated binding read");
              },
            },
          });
          const targeted = board.dispatch(
            {
              ...msg,
              payload: { prev: guard(prev), next: guard(next), changes },
            },
            current,
          );
          expect(targeted[0].patches).toEqual(plain[0].patches);
          checked = true;
        }
        return [];
      },
    });
    runtime.dispatch({
      id: "editor.field",
      payload: "quantity",
      event: { type: "input", value: "7" },
    });
    runtime.dispose();
    expect(checked).toBe(true);
  });
  it("guards against duplicate submissions and negative stock", () => {
    const editor = {
      ...draft(item),
      open: true,
      quantity: "9",
      direction: "out",
      note: "order",
    };
    const send = (saving: boolean) =>
      board.dispatch(
        { id: "editor.save" },
        { ...initial(), editor: { ...editor, saving } },
      );
    expect(send(true)).toEqual([]);
    expect(send(false).some((e) => e.plugin === "http")).toBe(false);
  });
  it("builds exactly one move and one text patch for shared rows", () => {
    const rows = Array.from({ length: 1000 }, (_, id) =>
      productRow({ ...item, id }),
    );
    const prev = { ...initial(), rows };
    const next = [rows[999], ...rows.slice(0, -1)];
    next[2] = { ...next[2], name: "Updated" };
    expect(
      board.view.diff(prev, { ...prev, rows: next }).map((p) => p.op),
    ).toEqual(["move", "text"]);
    expect(board.view.diff(prev, prev)).toEqual([]);
  });
  it("cancels the previous search and debounces the replacement", () => {
    const effects = board.dispatch(
      { id: "search", event: { type: "input", value: "Studio" } },
      initial(),
    );
    expect(effects[0]).toMatchObject({
      plugin: "http",
      type: "cancel",
      id: "results",
    });
    expect(effects.at(-1)).toMatchObject({
      plugin: "time",
      replyTo: "applySearch",
    });
  });
});
