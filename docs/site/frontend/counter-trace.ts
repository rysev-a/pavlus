import type { Effect } from "@pavlus/client";

export function counterTrace(id: string, effects: Effect[]) {
  return {
    id,
    effects: effects.map(({ plugin, type, ...data }, index) => ({
      index,
      name: plugin + "." + type,
      data: JSON.stringify(data),
      view: plugin === "dom",
    })),
  };
}
