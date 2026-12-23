import { attachChild, Component } from "@pavlus/client";
import type { Effect } from "@pavlus/core";
import type { SqlQuery } from "@pavlus/server";

export const photos = [
  "lake",
  "sound",
  "studio",
  "art",
  "bike",
  "forest",
  "street",
  "city",
  "wild",
  "cabin",
  "hike",
  "coast",
  "sunrise",
  "sunset",
  "books",
  "film",
  "stars",
  "peaks",
  "coffee",
  "sand",
  "surf",
  "alps",
];
export const media = (name: string) => "/media/" + name + ".jpg";
export const choices = photos.map((name) => ({ name, src: media(name) }));
export class Invalid extends Error {}
export function numberOf(input: unknown) {
  const n = Number(input);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2147483647)
    throw new Invalid("Unknown item.");
  return n;
}
export function line(input: unknown, max = 2000) {
  if (
    typeof input !== "string" ||
    !input.trim() ||
    input.length > max ||
    input.includes("\0")
  )
    throw new Invalid("Enter between 1 and " + max + " characters.");
  return input.trim();
}
export function imageOf(value: unknown) {
  if (typeof value !== "string" || !photos.includes(value))
    throw new Invalid("Choose a photo from the library.");
  return value;
}
export interface Page {
  url: string;
  area: string;
  id: number;
  tab: string;
  q: string;
}
export function route(value: unknown): Page {
  if (
    typeof value !== "string" ||
    value.length > 1600 ||
    !/^\/(?![\/\\])/.test(value) ||
    /[\r\n\t]/.test(value)
  )
    throw new Invalid("Invalid address.");
  const url = new URL(value, "http://local");
  const [, area = "", raw, ...extra] = url.pathname.split("/");
  const id = raw && /^\d+$/.test(raw) ? numberOf(raw) : 0;
  const named = ["u", "post", "groups", "messages"];
  const valid =
    !extra.some(Boolean) &&
    (!raw || (id && named.includes(area))) &&
    (!["u", "post"].includes(area) || id) &&
    [
      "",
      "u",
      "post",
      "groups",
      "friends",
      "messages",
      "events",
      "saved",
      "activity",
      "settings",
      "photos",
      "search",
      "music",
    ].includes(area);
  return {
    url: url.pathname + url.search,
    area: valid ? area : "missing",
    id,
    tab: url.searchParams.get("tab") ?? "",
    q: (url.searchParams.get("q") ?? "").trim().slice(0, 80),
  };
}
export type Local = {
  expanded: number;
  editor: number;
  removing: number;
  picker: boolean;
  photo: string;
  light: string;
  limit: number;
  create: boolean;
};
export const initial = (): Local => ({
  expanded: 0,
  editor: 0,
  removing: 0,
  picker: false,
  photo: "",
  light: "",
  limit: 8,
  create: false,
});
export type State = {
  viewer: number;
  page: Page;
  local: Local;
  track?: number;
};
export type Input = { key?: unknown; values: Record<string, string> };
export type Result = {
  notice?: string;
  url?: string;
  local?: Partial<Local>;
  reset?: boolean;
  privateTo?: number[];
  track?: number;
};
export function change(result: Result, query?: SqlQuery): Effect[] {
  return [{ plugin: "scene", type: "change", result, query }];
}
const modules = {
  posts: () => import("./modules/posts.ts"),
  social: () => import("./modules/social.ts"),
  inbox: () => import("./modules/inbox.ts"),
  music: () => import("./modules/music.ts"),
};
export type Feature = keyof typeof modules;
export function feature(page: Page): Feature {
  switch (page.area) {
    case "music":
      return "music";
    case "messages":
      return "inbox";
    case "settings":
    case "friends":
    case "events":
    case "activity":
      return "social";
    case "groups":
      if (!page.id) return "social";
  }
  return "posts";
}
// One root per socket. Registration changes the handler tree, never the state.
export class Session extends Component<State> {
  async activate(name: Feature) {
    if (!this.children?.[name])
      attachChild(this, name, { component: (await modules[name]()).default });
  }
  async event(
    s: State,
    event: string,
    input: Input,
    observe?: (id: string, effects: Effect[]) => void,
  ) {
    const report = (id: string, effects: Effect[]) => {
      observe?.(id, effects);
      return effects;
    };
    if (event === "search")
      return report(
        "search",
        change({
          url: "/search?q=" + encodeURIComponent(line(input.values.q, 80)),
        }),
      );
    const target = ["play", "stop", "favorite"].includes(event)
      ? "music"
      : ["connect", "disconnect", "accept", "join", "leave"].includes(event)
        ? "social"
        : feature(s.page);
    await this.activate(target);
    const id = target + "." + event;
    return report(id, this.dispatch({ id, payload: input }, s));
  }
}
