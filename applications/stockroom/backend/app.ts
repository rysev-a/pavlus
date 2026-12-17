import type { Effect, Message } from "@pavlus/client";
import { httpEffector as http, pgEffector as pg } from "@pavlus/server";
import { categories, limits, lowStock, maxStock } from "../models.ts";

export const routes = {
  "GET /api/ping": "ping",
  "GET /api/summary": "summary",
  "GET /api/products": "list",
  "GET /api/products/:id": "detail",
  "POST /api/products": "create",
  "POST /api/products/:id/adjust": "adjust",
  "GET /api/movements": "movements",
};

type Payload = {
  params?: { id?: string };
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  rows?: Record<string, unknown>[];
};
const fail = (status: number, error: string) => [http.json({ error }, status)];
const query = (sql: string, replyTo: string, params: unknown[] = []) => [
  pg.query(sql, { replyTo, onError: "failed" }, params),
];
function integer(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) return -1;
  const n = Number(value);
  return n > 2147483647 ? -1 : n;
}
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const category = (value: string) => categories.some((c) => c === value);
const columns = "id,name,category,location,stock,cents";

function list(q: Record<string, unknown>) {
  const limit = integer(q.limit ?? "25");
  const offset = integer(q.offset ?? "0");
  if (
    !limits.includes(limit) ||
    offset < 0 ||
    typeof (q.search ?? "") !== "string" ||
    text(q.search).length > 80
  )
    return fail(400, "Invalid page or search");
  const filters: string[] = [];
  const params: unknown[] = [limit + 1, offset];
  if (q.category) {
    if (!category(text(q.category))) return fail(400, "Unknown category");
    params.push(q.category);
    filters.push(`category = $${params.length}`);
  }
  if (q.status === "low") filters.push(`stock between 1 and ${lowStock}`);
  else if (q.status === "empty") filters.push("stock=0");
  else if (q.status === "ready") filters.push(`stock>${lowStock}`);
  else if (q.status) return fail(400, "Unknown status");
  if (text(q.search)) {
    params.push(text(q.search).replace(/^SKU-0*(\d+)$/i, "$1"));
    const p = "$" + params.length;
    filters.push(`(strpos(lower(name),lower(${p}))>0 or id::text=${p})`);
  }
  const where = filters.length ? " where " + filters.join(" and ") : "";
  const order =
    q.sort === "stock"
      ? "stock, id desc"
      : q.sort === "name"
        ? "name,id desc"
        : "id desc";
  return query(
    `select ${columns} from stockroom_products${where} order by ${order} limit $1 offset $2`,
    "listed",
    params,
  );
}

// The stock change and its receipt commit in a single PostgreSQL statement.
// Concurrent adjustments operate on the latest row, even when clients race.
const receipt = `, logged as (
  insert into stockroom_movements(product,delta,balance,note)
  select id,$1,stock,$2 from changed returning id
)
select changed.*, logged.id as receipt from changed cross join logged`;

export function app(message: Message): Effect[] {
  const {
    params,
    body = {},
    query: q = {},
    rows = [],
  } = (message.payload ?? {}) as Payload;
  const id = integer(params?.id);
  switch (message.id) {
    case "ping":
      return [http.json({ ok: true }, 200)];
    case "summary":
      return query(
        `select count(*)::int products,sum(stock)::float8 units,
      sum(cents::bigint*stock)::float8 value,
      count(*) filter(where stock between 1 and ${lowStock})::int low,
      count(*) filter(where stock=0)::int empty from stockroom_products`,
        "one",
      );
    case "list":
      return list(q);
    case "detail":
      if (id < 1) return fail(400, "Invalid product ID");
      return query(
        `select ${columns} from stockroom_products where id=$1`,
        "one",
        [id],
      );
    case "create": {
      const name = text(body?.name),
        group = text(body?.category),
        location = text(body?.location).toUpperCase();
      const cents = body?.cents,
        stock = body?.stock;
      if (
        !name ||
        name.length > 80 ||
        !category(group) ||
        !/^[A-Z]-\d{2}$/.test(location) ||
        typeof cents !== "number" ||
        !Number.isInteger(cents) ||
        cents < 1 ||
        cents > 100000000 ||
        typeof stock !== "number" ||
        !Number.isInteger(stock) ||
        stock < 0 ||
        stock > maxStock
      )
        return fail(
          400,
          "Check product name, category, price, opening stock and location.",
        );
      return query(
        `with changed as (insert into stockroom_products(name,category,location,cents,stock)
        values($3,$4,$5,$6,$1) returning ${columns})${receipt}`,
        "created",
        [stock, "Opening stock", name, group, location, cents],
      );
    }
    case "adjust": {
      const delta = body?.delta,
        note = text(body?.note);
      if (
        id < 1 ||
        typeof delta !== "number" ||
        !Number.isInteger(delta) ||
        !delta ||
        Math.abs(delta) > maxStock ||
        !note ||
        note.length > 100
      )
        return fail(400, "Enter a non-zero whole quantity and a short reason.");
      return query(
        `with changed as (update stockroom_products set stock=stock+$1
        where id=$3 and stock+$1 between 0 and ${maxStock} returning ${columns})${receipt}`,
        "adjusted",
        [delta, note, id],
      );
    }
    case "movements": {
      const product = integer(q.product);
      if (q.product !== undefined && product < 1)
        return fail(400, "Invalid product ID");
      return query(
        `select m.id,m.product,p.name,m.delta,m.balance,m.note,m.created
        from stockroom_movements m join stockroom_products p on m.product=p.id
        ${product > 0 ? "where product=$1" : ""} order by m.id desc limit 50`,
        "listed",
        product > 0 ? [product] : [],
      );
    }
    case "listed":
      return [http.json({ rows }, 200)];
    case "one":
      return rows[0]
        ? [http.json(rows[0], 200)]
        : fail(404, "Product not found");
    case "created":
      return [http.json(rows[0], 201)];
    case "adjusted":
      return rows[0]
        ? [http.json(rows[0], 200)]
        : fail(
            409,
            "Stock changed or product unavailable. Refresh and check the quantity.",
          );
    case "failed":
      return fail(503, "The inventory database is unavailable.");
    default:
      return [];
  }
}
