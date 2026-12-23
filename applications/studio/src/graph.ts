import { nodeIcons } from "./icons.ts";

export const kinds = {
  start: {
    name: "Start",
    icon: "play",
    tone: "mint",
    outputs: { next: "Start" },
  },
  check: {
    name: "Session check",
    icon: "shield",
    tone: "violet",
    outputs: { guest: "Guest", member: "Signed in" },
  },
  login: {
    name: "Login page",
    icon: "monitor",
    tone: "blue",
    outputs: { submit: "Sign in" },
  },
  signup: {
    name: "Registration",
    icon: "userPlus",
    tone: "blue",
    outputs: { success: "Registered", back: "Back to login" },
  },
  recovery: {
    name: "Password reset",
    icon: "mail",
    tone: "blue",
    outputs: { success: "Reset sent", back: "Back to login" },
  },
  request: {
    name: "Sign-in request",
    icon: "globe",
    tone: "orange",
    outputs: { success: "Success", error: "Error" },
  },
  save: {
    name: "Save session",
    icon: "database",
    tone: "teal",
    outputs: { next: "Continue" },
  },
  dashboard: {
    name: "Protected page",
    icon: "layout",
    tone: "blue",
    outputs: { logout: "Log out", expired: "Session expired" },
  },
  logout: {
    name: "Clear session",
    icon: "logOut",
    tone: "teal",
    outputs: { next: "Continue" },
  },
  custom: { name: "Custom node", icon: "code", tone: "violet", outputs: {} },
  page: { name: "Custom page", icon: "monitor", tone: "blue", outputs: {} },
} as const;
export type Kind = keyof typeof kinds;
export type Action = { id: string; label: string; to: string };
export type Step = {
  id: string;
  kind: Kind;
  name: string;
  icon?: string;
  path: string;
  x: number;
  y: number;
  actions: Action[];
};
export type Flow = { version: 1; name: string; nodes: Step[] };
export const isPage = (kind: Kind) => kinds[kind].tone === "blue";
export const hasRoute = (n: Step) =>
  isPage(n.kind) || (n.kind === "custom" && !!n.path);
export const acceptsActions = (kind: Kind) => isPage(kind) || kind === "custom";
export const required = (kind: Kind, id: string) =>
  Object.hasOwn(kinds[kind].outputs, id);
export function createStep(kind: Kind, id: string, x: number, y: number): Step {
  return {
    id,
    kind,
    name: kinds[kind].name,
    path: isPage(kind) ? "/" + id : "",
    x,
    y,
    actions: Object.entries(kinds[kind].outputs).map(([id, label]) => ({
      id,
      label,
      to: "",
    })),
  };
}

export const blank = (): Flow => ({
  version: 1,
  name: "New scenario",
  nodes: [createStep("start", "start", 470, 60)],
});

// Input documents are data. Only the finite step vocabulary can emit code.
export function readFlow(value: unknown): Flow {
  const flow = value as Flow;
  const text = (s: unknown, n = 80) => typeof s === "string" && s.length <= n;
  const key = (s: string) => text(s, 48) && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(s);
  function invalid(): never {
    throw Error("Choose a valid Pavlus Studio v1 scenario JSON file.");
  }
  if (
    !flow ||
    flow.version !== 1 ||
    !text(flow.name) ||
    !flow.name.trim() ||
    !Array.isArray(flow.nodes) ||
    !flow.nodes.length ||
    flow.nodes.length > 200
  )
    invalid();
  const ids = new Set<string>();
  for (const node of flow.nodes) {
    if (
      !node ||
      !key(node.id) ||
      ids.has(node.id) ||
      !text(node.kind) ||
      !Object.hasOwn(kinds, node.kind) ||
      (node.icon !== undefined &&
        (!text(node.icon) || !Object.hasOwn(nodeIcons, node.icon))) ||
      !text(node.name) ||
      !text(node.path, 160) ||
      ![node.x, node.y].every(
        (n) => Number.isFinite(n) && Math.abs(n) < 100000,
      ) ||
      !Array.isArray(node.actions) ||
      node.actions.length > 32
    )
      invalid();
    ids.add(node.id);
    const outputs = new Set<string>();
    for (const a of node.actions) {
      if (
        !a ||
        !key(a.id) ||
        outputs.has(a.id) ||
        !text(a.label) ||
        !text(a.to, 48) ||
        (!acceptsActions(node.kind) && !required(node.kind, a.id))
      )
        invalid();
      outputs.add(a.id);
    }
    if (Object.keys(kinds[node.kind].outputs).some((id) => !outputs.has(id)))
      invalid();
  }
  if (flow.nodes.filter((n) => n.kind === "start").length !== 1) invalid();
  return flow;
}

export type Issue = { node: string; text: string };
export function check(flow: Flow): Issue[] {
  const errors: Issue[] = [];
  const reported = new Set<string>();
  const fail = (n: Step, text: string) => {
    const key = n.id + ":" + text;
    if (reported.has(key)) return;
    reported.add(key);
    errors.push({ node: n.id, text: (n.name || n.id) + " · " + text });
  };
  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const routes = new Set<string>();
  for (const n of flow.nodes) {
    if (!n.name.trim()) fail(n, "Give this step a name");
    if (hasRoute(n)) {
      if (!/^\/[\w/-]*$/.test(n.path) || n.path.startsWith("//"))
        fail(n, "Use a path like /login");
      if (routes.has(n.path)) fail(n, "Duplicate page path");
      routes.add(n.path);
    }
    const messages = new Set<string>();
    for (const a of n.actions) {
      if (n.kind === "custom") {
        if (!/^[a-zA-Z][a-zA-Z0-9._-]*$/.test(a.label) || a.label === "paint")
          fail(n, "Use a message ID like order.approved");
        if (messages.has(a.label)) fail(n, "Duplicate message ID " + a.label);
        messages.add(a.label);
      } else if (!a.label.trim()) fail(n, "Name the action");
      if (!nodes.has(a.to)) fail(n, "Connect " + (a.label || a.id));
      else if (nodes.get(a.to)?.kind === "start")
        fail(n, "Start cannot be a destination");
    }
  }
  // Check all branches, including guest routes through intermediate pages.
  const reached = new Set<string>(),
    visited = new Set<string>(),
    active = new Set<string>();
  function visit(n: Step, auth: "guest" | "verified" | "member") {
    const state = n.id + ":" + auth;
    if (active.has(state)) return fail(n, "Automatic loop needs a user action");
    if (visited.has(state)) return;
    visited.add(state);
    reached.add(n.id);
    if (n.kind === "dashboard" && auth !== "member")
      fail(n, "Protected page reachable without a session");
    if (n.kind === "save" && auth !== "verified")
      fail(n, "Save only after successful sign-in");
    if (!acceptsActions(n.kind)) active.add(state);
    // Pages and custom nodes wait for external input. Walk their successors separately.
    for (const a of n.actions) {
      const target = nodes.get(a.to);
      if (!target) continue;
      let next = auth;
      if (
        n.kind === "check" &&
        a.id !== (auth === "member" ? "member" : "guest")
      )
        continue;
      if (n.kind === "save") next = "member";
      if (n.kind === "request")
        next = a.id === "success" ? "verified" : "guest";
      if (
        n.kind === "logout" ||
        (n.kind === "dashboard" && required(n.kind, a.id))
      )
        next = "guest";
      if (acceptsActions(n.kind)) pending.push(() => visit(target, next));
      else visit(target, next);
    }
    active.delete(state);
  }
  const pending: Array<() => void> = [];
  const start = flow.nodes.find((n) => n.kind === "start")!;
  visit(start, "guest");
  visit(start, "member");
  for (const next of pending) next();
  for (const n of flow.nodes)
    if (!reached.has(n.id)) fail(n, "Unreachable from start");
  return errors;
}
