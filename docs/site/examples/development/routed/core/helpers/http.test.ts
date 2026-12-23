import { afterEach, expect, test, vi } from "vitest";
import { Http } from "./http.js";

afterEach(() => { vi.unstubAllGlobals(); });

test.each(["products", "shops"])("HTTP replies with the requested id for %s", async name => {
  const data = [{ name: "Sample" }];
  const fetch = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", fetch);
  const http = new Http("/api/");
  const next = vi.fn();
  http.subscribe(next);
  await http.handle({ id: "load." + name, path: name });
  expect(fetch).toHaveBeenCalledWith("/api/" + name);
  expect(next).toHaveBeenCalledWith({ id: "load." + name, payload: data });
});
