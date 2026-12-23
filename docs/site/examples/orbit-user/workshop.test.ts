import { expect, test } from "vitest";
import type { Message } from "@pavlus/core";
import { applyChange, type StoreChange } from "@pavlus/client/plugins/store";
import {
  handle,
  initial,
  select,
  type State,
} from "../../frontend/workshop-app.ts";
import { templates } from "../../scripts/workshop-files.ts";
import { users } from "./backend/users.ts";

// Walk the actual effects, supplying only the replies that would arrive from I/O.
function send(state: State, message: Message) {
  const effects = handle(message, state);
  const next = effects.reduce(
    (s, effect) =>
      effect.plugin === "store"
        ? (applyChange(s, effect as StoreChange) as State)
        : s,
    state,
  );
  return {
    next,
    effects,
    request: effects.find((e) => e.plugin === "http" && e.type === "request")
      ?.body,
  };
}
const stopped = { running: false, generation: 0, offset: 0, logs: "" };
const live = {
  ...initial(templates),
  local: true,
  mounted: true,
  running: true,
  saved: templates,
};
const preview = { id: "previewed", payload: { request: "example12345" } };

test("offline visitors can follow the diagram without file or network effects", () => {
  const { next } = send(initial(templates), {
    id: "environment",
    payload: false,
  });
  for (const id of [
    "save",
    "create",
    "start",
    "submit",
    "query",
    "poll",
    "stop",
  ]) {
    expect(handle({ id }, next)).toEqual([]);
  }
  for (const action of select(next).steps) {
    const { next: selected } = send(next, {
      id: "jump",
      payload: action.index,
    });
    expect(selected.current).toBe(action.file);
    expect(select(selected).lines.filter((line) => line.hot)).toHaveLength(1);
  }
});

test("a failed batch retains completed files and retries at the first unsaved file", () => {
  const batch = send({ ...initial(templates), local: true }, { id: "create" });
  expect(batch.request).toMatchObject({
    action: "save",
    file: "frontend/form.pavlus",
  });
  expect(handle({ id: "create" }, batch.next)).toEqual([]);
  const second = send(batch.next, {
    id: "save.done",
    payload: { data: stopped },
  });
  expect(second.request).toMatchObject({ file: "frontend/client.js" });
  const failed = send(second.next, {
    id: "save.failed",
    payload: { error: "disk full" },
  });
  expect(failed.next.feedback).toBe("disk full");
  expect(Object.keys(failed.next.saved)).toEqual(["frontend/form.pavlus"]);
  expect(send(failed.next, { id: "create" }).request).toEqual(second.request);
});

test("replay respects drafts, manual jumps and reduced motion", () => {
  const edited = send(live, {
    id: "edit",
    event: { type: "input", value: "draft" },
  }).next;
  const replay = send(edited, preview);
  expect(replay.effects).toContainEqual(
    expect.objectContaining({
      plugin: "time",
      type: "setTimeout",
      replyTo: "advance",
    }),
  );
  const advanced = send(replay.next, { id: "advance" }).next;
  expect(advanced.step).toBe(1);
  expect(advanced.current).toBe(edited.current);
  expect(advanced.drafts[advanced.current]).toBe("draft");
  const jumped = send(advanced, { id: "jump", payload: 3 });
  expect(jumped.effects).toContainEqual({
    plugin: "time",
    type: "cancel",
    id: "replay",
  });
  expect(handle({ id: "advance" }, jumped.next)).toEqual([]);
  const reduced = send(live, {
    ...preview,
    payload: { ...preview.payload, reduced: true },
  });
  expect(reduced.next.current).toBe("frontend/users.pavlus");
  expect(reduced.next.replay).toBeNull();
});

test("polling sleeps in the background and cannot overwrite a pending command", () => {
  const hidden = send(live, { id: "visibility", payload: false });
  expect(handle({ id: "poll" }, hidden.next)).toEqual([]);
  const visible = send(hidden.next, { id: "visibility", payload: true });
  expect(send(visible.next, { id: "poll" }).request).toEqual({
    action: "status",
  });
  const command = send(visible.next, { id: "query" });
  expect(command.request).toEqual({ action: "command", command: "psql" });
  expect(
    handle({ id: "status.done", payload: { data: stopped } }, command.next),
  ).toEqual([]);
});

test("the pure server handler requests a Live plugin paint only for completed inserts", () => {
  const render = (_rows: object[], request: string) => request;
  const msg = {
    id: "users.listed",
    payload: { rows: [] },
    ctx: { connId: "browser", rid: "example12345" },
  };
  expect(users(msg, render)).toMatchObject([
    { type: "send", data: { ready: true } },
  ]);
  const effects = users({ ...msg, ctx: { ...msg.ctx, ack: 2 } }, render);
  expect(effects).toMatchObject([
    {
      plugin: "ws",
      type: "send",
      data: {
        ack: 2,
        plugins: ["workshop"],
        blocks: [{ slot: "users", html: "example12345" }],
      },
    },
    {
      plugin: "ws",
      type: "broadcast",
      except: "browser",
      data: { plugins: ["workshop"] },
    },
  ]);
});
