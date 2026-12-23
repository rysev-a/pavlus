import { Component, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import {
  storeEffector as store,
  type StorePaint,
} from "@pavlus/client/plugins/store";
import { categories, type Product } from "../models.ts";
import { template as view, type Handlers } from "./editor.pavlus";

// Parent embeds and local paints share the same compiled template.
export default view;

export function draft(product?: Product) {
  return {
    open: false,
    create: !product,
    id: product?.id ?? 0,
    name: product?.name ?? "",
    category: product?.category ?? categories[0],
    categories,
    location: product?.location ?? "A-01",
    stock: product?.stock ?? 0,
    price: "",
    direction: "in",
    quantity: product ? "1" : "0",
    note: "",
    saving: false,
    error: "",
    title: product ? "Adjust stock" : "New product",
    action: product ? "Save adjustment" : "Create product",
  };
}
type Draft = ReturnType<typeof draft>;
const paint = { onSuccess: "paint" };

export class Editor
  extends Component<Draft>
  implements Pick<Handlers, "field" | "save">
{
  override view = view;
  field({ payload, event }: Parameters<Handlers["field"]>[0]) {
    const key: keyof Draft = payload;
    if (
      ![
        "name",
        "category",
        "location",
        "quantity",
        "price",
        "direction",
        "note",
      ].includes(key)
    )
      return [];
    return [
      store.update<Draft>(
        (d) => {
          Object.assign(d, { [key]: event?.value ?? "", error: "" });
        },
        { onSuccess: "changed." + key },
      ),
    ];
  }
  "changed.*"(msg: Message) {
    return this.paint(msg);
  }
  save(_msg: Message, s: Draft) {
    if (s.saving) return [];
    const amount = Number(s.quantity);
    const delta = s.direction === "in" ? amount : -amount;
    if (!s.create && (s.stock + delta < 0 || !s.note.trim())) {
      return [
        store.set(
          "error",
          s.stock + delta < 0 ? "Insufficient stock." : "Enter a reason.",
          paint,
        ),
      ];
    }
    const body = s.create
      ? {
          name: s.name,
          category: s.category,
          location: s.location,
          cents: Math.round(Number(s.price) * 100),
          stock: amount,
        }
      : { note: s.note, delta };
    return [
      store.merge({ saving: true, error: "" }, paint),
      http.request({
        id: "save",
        url: s.create ? "/api/products" : `/api/products/${s.id}/adjust`,
        method: "POST",
        body,
        onSuccess: "saved",
        onError: "failed",
      }),
    ];
  }
  failed(msg: Message) {
    const { data } = msg.payload as { data?: { error: string } };
    return [
      store.merge(
        {
          saving: false,
          error:
            data?.error ||
            "Could not confirm the change. Check stock before retrying.",
        },
        paint,
      ),
    ];
  }
  paint({ payload }: Message) {
    const { prev, next, changes } = payload as StorePaint<Draft>;
    return [DomPlugin.update(view.diff(prev, next, changes))];
  }
}
