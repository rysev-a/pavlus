import { describe, expect, it } from "vitest";
import type { Message } from "@pavlus/client";
import { compile } from "../src/compiler.ts";
import { blank, check, readFlow, createStep, type Flow } from "../src/graph.ts";
import { edit, example, initial, type Editor } from "../src/editor.ts";
import type { Scenario, Session } from "../player/player.ts";

async function build(flow = example()): Promise<Scenario> {
  const url =
    "data:text/javascript;base64," +
    Buffer.from(compile(flow, false)).toString("base64");
  return import(/* @vite-ignore */ url);
}

function journey(plan: Scenario, signedIn = false) {
  let state = {
    ...plan.initial,
    member: signedIn,
    email: "demo@example.com",
    password: "pavlus",
  };
  return {
    get state() {
      return state;
    },
    send(id: string, value?: string) {
      const effects = plan.scenario(
        { id, event: { type: "input", value } },
        Object.freeze(state),
      );
      for (const effect of effects)
        if (effect.plugin === "store") {
          state = { ...state, ...(effect.value as Partial<Session>) };
        }
      return effects;
    },
  };
}

describe("compiled application", () => {
  it("uses pure handlers, with session, HTTP and navigation driven by messages", async () => {
    const app = journey(await build());
    expect(app.send("start")[1]).toMatchObject({
      plugin: "time",
      replyTo: "next",
    });
    expect(app.send("next")[1]).toMatchObject({ replyTo: "guest" });
    expect(app.send("guest")[1]).toMatchObject({
      plugin: "router",
      url: "#/login",
    });
    expect(app.send("success")).toEqual([]);
    expect(app.send("submit")[1]).toMatchObject({
      plugin: "http",
      url: "/login",
      method: "POST",
      onSuccess: "success",
      onError: "error",
    });
    app.send("success");
    expect(app.state).toMatchObject({
      step: "save",
      member: true,
      password: "",
    });
    app.send("next");
    expect(app.state.step).toBe("dashboard");
    app.send("expired");
    expect(app.state.member).toBe(false);
    app.send("next");
    expect(app.state.step).toBe("login");
  });
  it("branches on the initial session", async () => {
    const app = journey(await build(), true);
    app.send("start");
    expect(app.send("next")[1]).toMatchObject({ replyTo: "member" });
    app.send("member");
    expect(app.state.step).toBe("dashboard");
  });
  it("validates the form and returns a failed login to an editable screen", async () => {
    const app = journey(await build());
    for (const id of ["start", "next", "guest"]) app.send(id);
    app.send("$email", "abc");
    expect(app.send("submit").map((e) => e.plugin)).toEqual(["store"]);
    expect(app.state.error).toMatch(/email/);
    app.send("$email", "user@example.test");
    app.send("submit");
    app.send("error");
    expect(app.state).toMatchObject({
      step: "login",
      member: false,
      password: "",
    });
    expect(app.state.error).toMatch(/failed/);
  });
  it("changes executable behaviour by changing a wire", async () => {
    const flow = example();
    const [start] = flow.nodes;
    const welcome = createStep("page", "welcome", 0, 0);
    welcome.actions.push({
      id: "enter",
      label: "Continue",
      to: start.actions[0].to,
    });
    flow.nodes.push(welcome);
    start.actions[0].to = welcome.id;
    const app = journey(await build(flow));
    app.send("start");
    app.send("next");
    expect(app.state.step).toBe("welcome");
    app.send("enter");
    expect(app.state.step).toBe("check");
  });
  it("waits at a custom node until its host sends the configured message", async () => {
    const flow = blank();
    const approval = createStep("custom", "review", 0, 120);
    const done = createStep("custom", "done", 0, 240);
    flow.nodes[0].actions[0].to = approval.id;
    approval.actions.push({
      id: "action1",
      label: "order.approved",
      to: done.id,
    });
    flow.nodes.push(approval, done);
    const saved = readFlow(JSON.parse(JSON.stringify(flow)));
    expect(compile(saved)).not.toMatch(/password|router|http|demo@example/);
    const plan = await build(saved);
    expect(plan.screens.some((n) => n.kind === "custom")).toBe(false);
    const app = journey(plan);
    app.send("start");
    expect(app.send("next").map((e) => e.plugin)).toEqual(["store"]);
    expect(app.state.step).toBe("review");
    expect(app.send("action1")).toEqual([]);
    expect(app.send("order.approved").map((e) => e.plugin)).toEqual(["store"]);
    expect(app.state.step).toBe("done");
  });
  it("allows custom message loops, but rejects duplicate message IDs", () => {
    const flow = blank();
    const step = createStep("custom", "waiting", 0, 100);
    flow.nodes[0].actions[0].to = step.id;
    step.actions.push({ id: "a", label: "retry", to: step.id });
    flow.nodes.push(step);
    expect(check(flow)).toEqual([]);
    step.actions.push({ id: "b", label: "retry", to: step.id });
    expect(() => compile(flow)).toThrow(/Duplicate message ID/);
  });
  it("navigates on entry to a routed custom node and still waits for the host", async () => {
    const flow = blank();
    const review = createStep("custom", "review", 0, 120);
    review.icon = "cart";
    review.path = "/orders/review";
    flow.nodes[0].actions[0].to = review.id;
    flow.nodes.push(review);
    const plan = await build(readFlow(JSON.parse(JSON.stringify(flow))));
    expect(plan).toMatchObject({
      customSteps: [
        { id: "review", icon: "cart", path: "/orders/review", messages: [] },
      ],
    });
    const app = journey(plan);
    app.send("start");
    expect(app.send("next")).toMatchObject([
      { plugin: "store", value: { step: "review" } },
      { plugin: "router", type: "navigate", url: "#/orders/review" },
    ]);
    expect(app.send("next")).toEqual([]);
  });
  it("validates optional URLs together with page routes", () => {
    const flow = example();
    const review = createStep("custom", "review", 0, 0);
    flow.nodes.push(review);
    flow.nodes
      .find((n) => n.kind === "login")!
      .actions.push({
        id: "review",
        label: "Review",
        to: review.id,
      });
    for (const path of ["https://example.test", "//example.test", "login"]) {
      review.path = path;
      expect(() => compile(flow)).toThrow(/Use a path/);
    }
    review.path = "/login";
    expect(() => compile(flow)).toThrow(/Duplicate page path/);
    review.path = "";
    expect(check(flow)).toEqual([]);
  });
  it("escapes screen data also when embedded in HTML", async () => {
    const flow = example();
    flow.nodes[0].name = "</script><script>throw 1</script>";
    expect(compile(flow, false)).not.toContain("</script>");
    expect((await build(flow)).screens[0].name).toBe(flow.nodes[0].name);
  });
});

describe("graph checks", () => {
  it("allows interactive loops but rejects automatic cycles", () => {
    const flow = example();
    expect(check(flow)).toEqual([]);
    flow.nodes[1].actions[0].to = "check";
    expect(() => compile(flow)).toThrow(/loop/);
  });
  it("finds dangling connections, unused steps and duplicate routes", () => {
    const flow = example();
    flow.nodes[2].actions[1].to = "";
    flow.nodes[3].path = "/login";
    const messages = check(flow)
      .map((e) => e.text)
      .join("\n");
    expect(messages).toMatch(/Connect Sign up/);
    expect(messages).toMatch(/Unreachable/);
    expect(messages).toMatch(/Duplicate/);
  });
  it("checks indirect paths to the dashboard and saving a session", () => {
    const flow = example();
    for (const [to, pattern] of [
      ["dashboard", /Protected/],
      ["save", /Save only/],
    ] as const) {
      flow.nodes[3].actions[1].to = to;
      expect(() => compile(flow)).toThrow(pattern);
    }
  });
  it("rejects malformed, ambiguous or unknown steps on import", () => {
    for (const invalid of [
      { kind: "script" },
      { icon: "unknown" },
      { icon: "constructor" },
      { actions: [] },
      { id: "login" },
      { x: NaN },
    ]) {
      const flow = example();
      Object.assign(flow.nodes[0], invalid);
      expect(() => readFlow(flow)).toThrow();
    }
  });
});

describe("editor history", () => {
  const send = (s: Editor, msg: Message) => {
    const effect = edit(msg, s).find((e) => e.plugin === "store");
    return { ...s, ...(effect?.value as Partial<Editor>) };
  };
  it("keeps group previews transient and commits a single translation", () => {
    const s = initial(example());
    const group = send(s, { id: "toggle", payload: "signup" });
    const movement = { ids: group.selection, dx: 13, dy: -42 };
    const dragging = send(group, { id: "drag", payload: movement });
    expect(dragging.flow).toBe(s.flow);
    expect(dragging.past).toHaveLength(0);
    expect(send(dragging, { id: "cancelGesture" })).toEqual(group);
    const moved = send(dragging, { id: "move", payload: movement });
    expect(moved.past).toEqual([s.flow]);
    expect(moved.selection).toEqual(["login", "signup"]);
    expect(moved.flow.nodes).toEqual(
      s.flow.nodes.map((n) =>
        movement.ids.includes(n.id) ? { ...n, x: n.x + 13, y: n.y - 42 } : n,
      ),
    );
    expect(send(moved, { id: "undo" }).flow).toEqual(s.flow);
  });

  it("prevents single-step actions from editing a group or empty selection", () => {
    const s = initial(example());
    for (const id of ["clearSelection", "selectAll"]) {
      const selection = send(s, { id });
      expect(edit({ id: "delete" }, selection)).toEqual([]);
      expect(edit({ id: "addAction" }, selection)).toEqual([]);
    }
  });

  it("records a rewire as one undoable change and blocks invalid exports", () => {
    const s = initial(example());
    const changed = send(s, {
      id: "drop",
      payload: { from: "login", action: "submit", to: "dashboard" },
    });
    expect(changed.past).toHaveLength(1);
    expect(send(changed, { id: "export", payload: "ts" }).menu).toBe("issues");
    const undo = send(changed, { id: "undo" });
    expect(undo.flow).toEqual(s.flow);
    expect(send(undo, { id: "redo" }).flow).toEqual(changed.flow);
  });
});
