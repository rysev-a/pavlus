import { readdirSync } from "node:fs";
import { type SqlQuery } from "@pavlus/server";
import { describe, expect, it } from "vitest";
import {
  Invalid,
  initial,
  route,
  Session,
  type State,
} from "../server/domain.ts";
import { audio } from "../server/music.ts";
import { photoRequest } from "../server/photos.ts";
import {
  bound,
  changes,
  fingerprint,
  html,
  template,
} from "../server/render.ts";

const state = (path: string): State => ({
  page: route(path),
  viewer: 1,
  local: initial(),
});
describe("server-owned children", () => {
  it("loads each feature once and routes actions only through a registered child", async () => {
    const owner = new Session();
    expect(owner.children).toBeUndefined();
    await owner.activate("posts");
    const child = owner.children!.posts;
    await owner.activate("posts");
    expect(owner.children!.posts).toBe(child);
    const other = new Session();
    const [effect] = await owner.event(state("/messages/2"), "send", {
      values: { body: "hello" },
    });
    expect(effect.query).toMatchObject({ params: [1, 2, "hello"] });
    expect(effect.result).toMatchObject({ privateTo: [1, 2] });
    expect(Object.keys(owner.children!)).toEqual(["posts", "inbox"]);
    expect(other.children).toBeUndefined();
  });
  it("binds post data and sender separately from browser-supplied values", async () => {
    const input = "Eve's <img src=x>";
    const [effect] = await new Session().event(state("/"), "publish", {
      values: { body: input, author: "12" },
    });
    const q = effect.query as SqlQuery;
    expect(q.params[0]).toBe(1);
    expect(q.sql).not.toContain(input);
    expect(q.params).toContain(input);
  });
  it("checks ownership in the statement and requires a confirmation", async () => {
    const root = new Session(),
      s = state("/");
    const payload = { key: 24, values: {} };
    expect(await root.event(s, "confirm", payload)).toEqual([]);
    s.local.removing = 24;
    const [e] = await root.event(s, "confirm", payload);
    expect(e.query).toMatchObject({ params: [1, 24] });
    expect((e.query as SqlQuery).sql).toContain("where author=");
  });
  it("rejects empty posts, bad IDs and overlong messages", async () => {
    const owner = new Session();
    await expect(
      owner.event(state("/"), "publish", { values: { body: " " } }),
    ).rejects.toThrow(Invalid);
    await expect(
      owner.event(state("/"), "like", { key: -1, values: {} }),
    ).rejects.toThrow(Invalid);
    await expect(
      owner.event(state("/messages/2"), "send", {
        values: { body: "a".repeat(1501) },
      }),
    ).rejects.toThrow(Invalid);
  });
  it.each([
    "//elsewhere",
    "/\\outside",
    "https://elsewhere",
    "/post/999999999999999",
  ])("rejects malformed or external paths %s", (path) =>
    expect(() => route(path)).toThrow(Invalid),
  );
  it("keeps navigation local and decodes the search term once", () => {
    expect(route("/search?q=a%26b")).toMatchObject({
      area: "search",
      q: "a&b",
    });
    expect(route("/u")).toMatchObject({ area: "missing" });
  });
});
describe("progressive rendering", () => {
  it("compiles every trusted template on the backend", () => {
    for (const file of readdirSync("views"))
      expect(template(file.split(".")[0]).diff).toBeTypeOf("function");
  });
  it("adopts matching HTML, sends a full region on mismatch and restricts bindings", () => {
    const view = template("activity");
    const region = {
      view,
      key: "activity",
      slot: "page",
      state: { fresh: 1, items: [], empty: true },
    };
    const prev = [region];
    expect(changes(prev, undefined, fingerprint(prev.map(html)))).toEqual([]);
    expect(changes(prev, undefined, "old")[0]).toHaveProperty("html");
    expect(bound(prev, "read", null)).toBe(true);
    expect(bound(prev, "read", 123)).toBe(false);
    expect(bound(prev, "network.restart", null)).toBe(false);
    const next = [{ ...region, state: { ...region.state, fresh: 0 } }];
    expect(bound(next, "read", null)).toBe(false);
    expect(changes(next, prev)).toEqual([
      { slot: "page", patches: [expect.objectContaining({ op: "clear" })] },
    ]);
  });
  it("refuses other origins and non-image uploads before using the database", async () => {
    const send = (origin: string) =>
      photoRequest(
        {
          path: "/upload",
          method: "POST",
          body: Buffer.alloc(64),
          headers: {
            origin,
            host: "localhost:5201",
            "content-type": "image/png",
          },
        },
        1,
        async () => {
          throw Error("unexpected query");
        },
      );
    expect(await send("http://outside.test")).toMatchObject({ status: 403 });
    expect(await send("http://localhost:5201")).toMatchObject({ status: 415 });
  });
  it("serves only known audio tracks and reuses their rendered samples", () => {
    expect(audio(99)).toBeUndefined();
    const wav = audio(1)!;
    expect(wav).toBe(audio(1));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  });
});
