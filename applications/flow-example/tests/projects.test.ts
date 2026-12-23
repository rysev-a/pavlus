import { flow } from "@pavlus/server/testing";
import { describe, expect, it } from "vitest";
import { app } from "../backend/app.ts";
import { routes } from "../backend/routes.ts";

function request() {
  const api = flow(app, { routes });
  const ctx = { rid: "test-request", conn: "http" };
  const [query] = api.send({
    id: "http.request",
    payload: { method: "GET", path: "/projects" },
    ctx,
  });
  return { api, query, ctx };
}

describe("GET /projects", () => {
  it("preserves the request context through the query and response", () => {
    const { api, query, ctx } = request();
    expect(query).toMatchObject({
      plugin: "pg",
      type: "query",
      replyTo: "projects.listed",
      params: [],
      ctx,
    });
    expect(query.sql).toMatch(/order by updated_at desc, id desc/i);
    const rows = [{ id: 27, name: "Test", updated_at: "2026-01-03T00:00:00Z" }];
    expect(
      api.send({ id: "projects.listed", payload: { rows }, ctx }),
    ).toMatchObject([
      {
        plugin: "http",
        type: "respond",
        status: 200,
        json: { projects: rows },
        ctx,
      },
    ]);
  });

  it("returns an empty list when there are no rows", () => {
    const { api, ctx } = request();
    const [reply] = api.send({
      id: "projects.listed",
      payload: { rows: [] },
      ctx,
    });
    expect(reply.json).toEqual({ projects: [] });
  });

  it("reports unavailability without exposing database errors", () => {
    const { api, query, ctx } = request();
    expect(query.onError).toBe("projects.failed");
    const [reply] = api.send({
      id: "projects.failed",
      payload: { error: "internal error" },
      ctx,
    });
    expect(reply.status).toBe(503);
    expect(reply.json).toEqual({ error: "Could not load projects" });
  });
});
