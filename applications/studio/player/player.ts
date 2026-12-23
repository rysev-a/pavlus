import { createApp, type Message, type Effect } from "@pavlus/client";
import {
  DomPlugin,
  createHttpPlugin,
  createRouterPlugin,
  createStorePlugin,
  createTimePlugin,
} from "@pavlus/client/plugins";
import view from "./page.pavlus";
import { accounts, handle } from "./api.ts";

export type Session = {
  step: string;
  member: boolean;
  verified: boolean;
  email: string;
  password: string;
  busy: boolean;
  error: string;
  notice: string;
};
export type Scenario = {
  initial: Session;
  scenario: (msg: Message, state: Session) => Effect[];
  screens: {
    id: string;
    kind: string;
    name: string;
    path: string;
    actions: { id: string; label: string }[];
  }[];
};
// Only bundled for a standalone HTML download.
export function play(root: Element, plan: Scenario) {
  const users = accounts();
  const http = createHttpPlugin({
    fetch: async (url, options) => {
      await new Promise((resolve) => setTimeout(resolve, 560));
      const status = handle(
        users,
        String(url),
        JSON.parse(String(options?.body)),
      );
      return new Response("{}", { status });
    },
  });
  function present(s: Session) {
    const current = plan.screens.find((n) => n.id === s.step);
    const kind = current?.kind;
    const form = kind === "login" || kind === "signup" || kind === "recovery";
    return {
      ...s,
      current: !!current,
      member: kind === "dashboard",
      form,
      passwordField: kind !== "recovery",
      pending: current && !current.path,
      title: current?.name,
      path: current?.path || "Working…",
      submit: s.busy
        ? "Sending…"
        : kind === "login"
          ? current?.actions.find((a) => a.id === "submit")?.label
          : kind === "signup"
            ? "Create account"
            : "Reset password",
      links:
        current?.actions.filter((a) => kind !== "login" || a.id !== "submit") ??
        [],
    };
  }
  function message(msg: Message, s: Session) {
    if (msg.id === "act") return { id: String(msg.payload) };
    if (msg.id === "emailInput") return { ...msg, id: "$email" };
    if (msg.id === "passwordInput") return { ...msg, id: "$password" };
    if (
      msg.id === "submit" &&
      plan.screens.find((n) => n.id === s.step)?.kind !== "login"
    )
      return { id: "$send" };
    return msg;
  }
  const router = createRouterPlugin();
  const store = createStorePlugin<Session>(
    { ...plan.initial, email: "demo@example.com", password: "pavlus" },
    { maxHistory: 0 },
  );
  const component = {
    view: { ...view, render: (s: Session) => view.render(present(s)) },
    dispatch(msg: Message, state: Session) {
      if (msg.id === "paint") {
        const { prev, next } = msg.payload as { prev: Session; next: Session };
        return [DomPlugin.update(view.diff(present(prev), present(next)))];
      }
      return plan.scenario(message(msg, state), state);
    },
  };
  const app = createApp<Session>({
    mount: root,
    plugins: {
      store,
      dom: new DomPlugin(),
      time: createTimePlugin(),
      http,
      router,
    },
    init: { id: "start" },
    app: component,
  });
  return app;
}
