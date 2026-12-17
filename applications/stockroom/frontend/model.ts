import type { Movement, Product, Summary } from "../models.ts";
import { categories, limits, lowStock } from "../models.ts";
import { draft } from "./editor.ts";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const compact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});
const count = new Intl.NumberFormat("en-US");
const time = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});
export const sku = (id: number) => "SKU-" + String(id).padStart(6, "0");
export function productRow(product: Product) {
  const level =
    product.stock === 0 ? "empty" : product.stock <= lowStock ? "low" : "ready";
  return {
    ...product,
    sku: sku(product.id),
    price: currency.format(product.cents / 100),
    level,
    label:
      level === "ready"
        ? "In stock"
        : level === "low"
          ? "Low stock"
          : "Out of stock",
  };
}
export type Row = ReturnType<typeof productRow>;
export function movementRow(m: Movement) {
  return {
    ...m,
    sku: sku(m.product),
    amount: m.delta > 0 ? "+" + m.delta : String(m.delta),
    positive: m.delta > 0,
    date: time.format(new Date(m.created)),
  };
}
export const initial = () => ({
  rows: [] as Row[],
  movements: [] as ReturnType<typeof movementRow>[],
  summary: null as Summary | null,
  loading: true,
  error: "",
  notice: "",
  statsError: false,
  history: false,
  search: "",
  category: "",
  status: "",
  limit: 25,
  offset: 0,
  more: false,
  sort: "recent",
  editor: draft(),
});
export type State = ReturnType<typeof initial>;
// Each select is rebuilt when returning from Movements. Set the selected
// option on insertion as the select itself mounts before its children.
function choices(labels: Record<string, string>, current: string | number) {
  return Object.entries(labels).map(([value, label]) => ({
    value,
    label,
    selected: value === String(current),
  }));
}
const groups = {
  "": "All categories",
  ...Object.fromEntries(categories.map((name) => [name, name])),
};
const statuses = {
  "": "All statuses",
  ready: "In stock",
  low: "Low stock",
  empty: "Out of stock",
};
const sorts = {
  recent: "Newest first",
  name: "Name A–Z",
  stock: "Lowest stock",
};
const sizes = Object.fromEntries(limits.map((n) => [n, count.format(n)]));
export function display(s: State) {
  const n = s.summary;
  const filtered = !!(s.search || s.status || s.category);
  const position = s.rows.length
    ? count.format(s.offset + 1) + "–" + count.format(s.offset + s.rows.length)
    : "0";
  return {
    ...s,
    groups: choices(groups, s.category),
    statuses: choices(statuses, s.status),
    sorts: choices(sorts, s.sort),
    sizes: choices(sizes, s.limit),
    inventory: !s.history,
    products: n ? count.format(n.products) : "—",
    low: n ? count.format(n.low) : "—",
    empty: n ? count.format(n.empty) : "—",
    total: n ? compact.format(n.value / 100) : "—",
    exact: n ? currency.format(n.value / 100) : "",
    connected:
      n && !s.statsError
        ? "Connected"
        : s.statsError
          ? "Unavailable"
          : "Connecting",
    range: s.loading
      ? "Loading…"
      : filtered
        ? position + " matches"
        : position + " of " + (n ? count.format(n.products) : "…"),
    filtered,
    first: !s.offset || s.loading,
    last: !s.more || s.loading,
    noResults: !s.loading && !s.rows.length && !s.error,
    noMoves: !s.loading && !s.movements.length && !s.error,
    busy: s.loading ? "Loading…" : "",
    locked: s.editor.open,
  };
}
