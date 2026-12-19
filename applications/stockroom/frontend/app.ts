import {
  Component,
  type Click,
  type Change,
  type Input,
  type Effect,
  type Message,
  viewOf,
} from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import type { Movement, Product, Summary } from "../models.ts";
import { template, type Handlers } from "./app.pavlus";
import { draft, Editor } from "./editor.ts";
import {
  display,
  movementRow,
  productRow,
  type Row,
  type State,
} from "./model.ts";

const paint = { onSuccess: "paint" };
const change = (v: Partial<State>) => store.merge(v, paint);
const summary = () =>
  http.request({
    id: "summary",
    url: "/api/summary",
    onSuccess: "stats",
    onError: "offline",
  });
function load(s: State, patch: Partial<State> = {}): Effect[] {
  const next = { ...s, ...patch };
  const { limit, offset, search, status, category, sort } = next;
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    search,
    status,
    category,
    sort,
  });
  return [
    time.cancel("search"),
    change({ ...patch, loading: true, error: "" }),
    http.request({
      id: "results",
      url: next.history ? "/api/movements" : "/api/products?" + query,
      onSuccess: next.history ? "moves" : "listed",
      onError: "failed",
    }),
  ];
}

export class Inventory
  extends Component<State>
  implements Handlers<Row, State>
{
  override view = viewOf<State>(template, { select: display })!;
  override children = { editor: { component: new Editor(), key: "editor" } };
  mounted(_: Message, s: State) {
    return [...load(s), summary()];
  }
  refresh(_: Message, s: State) {
    return [...load(s), summary()];
  }
  stats({ payload }: Message) {
    return [
      change({
        summary: (payload as { data: Summary }).data,
        statsError: false,
      }),
    ];
  }
  offline() {
    return [change({ statsError: true })];
  }
  listed({ payload }: Message, s: State) {
    const { rows } = (payload as { data: { rows: Product[] } }).data;
    return [
      change({
        loading: false,
        rows: rows.slice(0, s.limit).map(productRow),
        more: rows.length > s.limit,
      }),
    ];
  }
  moves({ payload }: Message) {
    const { rows } = (payload as { data: { rows: Movement[] } }).data;
    return [change({ loading: false, movements: rows.map(movementRow) })];
  }
  failed() {
    return [
      change({
        loading: false,
        error: "Could not load inventory. Check the API and try again.",
      }),
    ];
  }
  switchTab(msg: Click<"inventory" | "moves">, s: State) {
    return load(s, { history: msg.payload === "moves" });
  }
  search(msg: Input) {
    return [
      http.cancel("results"),
      change({ search: msg.event?.value ?? "", offset: 0, loading: true }),
      time.setTimeout("search", 250, "applySearch"),
    ];
  }
  applySearch(_: Message, s: State) {
    return load(s);
  }
  filter(msg: Change<"category" | "sort" | "status" | "limit">, s: State) {
    const key = String(msg.payload),
      value = msg.event?.value ?? "";
    if (!["category", "sort", "status", "limit"].includes(key)) return [];
    return load(s, {
      [key]: key === "limit" ? Number(value) : value,
      offset: 0,
    });
  }
  clear(_: Message, s: State) {
    return load(s, { category: "", status: "", search: "", offset: 0 });
  }
  page(msg: Click<"next" | "previous">, s: State) {
    return load(s, {
      offset: Math.max(
        0,
        s.offset + (msg.payload === "next" ? s.limit : -s.limit),
      ),
    });
  }
  edit({ payload }: Click<Row["id"] | undefined>, s: State) {
    const row = s.rows.find((r) => r.id === payload);
    if (payload !== undefined && !row) return [];
    return [change({ editor: { ...draft(row), open: true } })];
  }
  "editor.close"(_: Message, s: State) {
    if (s.editor.saving) return [];
    return [change({ editor: draft() })];
  }
  "editor.key"(msg: Message, s: State) {
    return msg.event?.key === "Escape" ? this["editor.close"](msg, s) : [];
  }
  "editor.saved"(msg: Message, s: State) {
    const product = (msg.payload as { data: Product }).data;
    const reset = s.editor.create
      ? { offset: 0, sort: "recent", status: "", category: "", search: "" }
      : {};
    return [
      ...load(s, {
        ...reset,
        editor: draft(),
        notice: product.name + " · " + product.stock + " in stock",
      }),
      summary(),
      time.setTimeout("notice", 3500, "clearNotice"),
    ];
  }
  clearNotice() {
    return [change({ notice: "" })];
  }
  paint({ payload }: Message) {
    const { prev, next } = payload as { prev: State; next: State };
    const effects: Effect[] = [DomPlugin.update(this.view.diff(prev, next))];
    if (next.editor.open && !prev.editor.open)
      effects.push(DomPlugin.focus("#firstField"));
    if (!next.editor.open && prev.editor.open)
      effects.push(
        DomPlugin.focus(
          prev.editor.id ? `[data-product="${prev.editor.id}"]` : "#add",
        ),
      );
    return effects;
  }
}
