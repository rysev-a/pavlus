import {
  createApp,
  viewOf,
  type Message,
  type Plugin,
  type Effect,
} from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import {
  type Capture,
  type Turn,
  parse,
  simulate,
  exportTurn,
} from "./session.ts";
import view from "./playground.pavlus";
import { css } from "./style.ts";

const pretty = (v: unknown) =>
  JSON.stringify(
    v,
    (_, val) => (typeof val === "function" ? "ƒ recipe()" : val),
    2,
  ) ?? "null";
function initial(c: Capture) {
  const { message, state } = JSON.parse(c.json);
  const fn = typeof c.subject === "function";
  return {
    state: pretty(state),
    message: pretty(message),
    payload: '{ "status": 200, "data": {} }',
    error: "",
    turns: [] as Turn[],
    kind: fn ? "handler" : "class",
    module:
      "./" +
      (c.path
        .split(".")
        .filter((t) => /^[a-z]/i.test(t))
        .at(-1) ?? "app") +
      ".ts",
    symbol:
      typeof c.subject === "function"
        ? c.subject.name
        : c.subject.constructor.name,
  };
}
type State = ReturnType<typeof initial> & { index: number };
function replies(turns: Turn[]) {
  return turns
    .flatMap((t, i) =>
      t.effects.flatMap((e) =>
        e.plugin === "store" || t.resolved?.includes(e)
          ? []
          : ["onSuccess", "onError", "replyTo"].flatMap((key) => {
              const id = e[key];
              return typeof id === "string"
                ? [{ id, label: `#${i + 1} · ${key} → ${id}`, effect: e }]
                : [];
            }),
      ),
    )
    .map((r, index) => ({ ...r, index }));
}
export function openPlayground(captures: Capture[], selected: Capture) {
  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<style>" +
    css +
    '</style><dialog aria-label="Pavlus Playground"><div id="lab"></div></dialog>';
  document.body.append(host);
  const dialog = shadow.querySelector("dialog")!;
  const root = dialog.querySelector("#lab")!;
  const start = { ...initial(selected), index: captures.indexOf(selected) };
  const calls = captures
    .map((c, index) => ({
      index,
      label: `#${c.seq} · ${c.path || "Root"} / ${JSON.parse(c.json).message.id}`,
    }))
    .reverse();
  function present(s: State) {
    const choices = replies(s.turns);
    return {
      ...s,
      isClass: s.kind === "class",
      isHandler: s.kind === "handler",
      calls: calls.map((c) => ({ ...c, active: c.index === s.index })),
      empty: !s.turns.length,
      turns: s.turns.map((t, index) => ({
        index,
        latest: index === s.turns.length - 1,
        title: `#${index + 1}  ${t.message.id} · ${t.effects.length} effects`,
        output: pretty(t.effects),
      })),
      replies: choices,
      hasReplies: !!choices.length,
    };
  }
  const lab = (type: string, data?: unknown) => ({ plugin: "lab", type, data });
  function playground(m: Message, s: State): Effect[] {
    const c = captures[s.index];
    const change = (patch: Partial<State>, ...effects: Effect[]) => {
      const next = { ...s, error: "", ...patch };
      return [
        store.set("", next),
        DomPlugin.update(view.diff(present(s), present(next))),
        ...effects,
      ];
    };
    try {
      switch (m.id) {
        case "close":
          return [lab("close")];
        case "select":
        case "reset": {
          const index = m.id === "reset" ? s.index : Number(m.event?.value);
          return change({ ...initial(captures[index]), index }, lab("preview"));
        }
        case "edit":
          return change({ [String(m.payload)]: String(m.event?.value ?? "") });
        case "preview":
          parse(s.state);
          return change({}, lab("preview"));
        case "export":
          return [
            lab(
              "download",
              exportTurn(
                c,
                s.turns[Number(m.payload)],
                s.module,
                s.symbol,
                s.kind === "class" ? "class" : "handler",
              ),
            ),
          ];
        case "reply":
        case "run":
        case "interact": {
          const reply =
            m.id === "reply" ? replies(s.turns)[Number(m.payload)] : null;
          const message = reply
            ? { id: reply.id, payload: parse(s.payload) }
            : m.id === "run"
              ? parse(s.message)
              : m.payload;
          const turns = simulate(c.subject, { state: parse(s.state), message });
          const next = turns.at(-1)!.next;
          const past = reply
            ? s.turns.map((t) =>
                t.effects.includes(reply.effect)
                  ? { ...t, resolved: [...(t.resolved ?? []), reply.effect] }
                  : t,
              )
            : s.turns;
          return change(
            {
              state: pretty(next),
              message: pretty(message),
              turns: [...past, ...turns].slice(-50),
            },
            lab("preview"),
          );
        }
        case "error":
          return change({ error: String(m.payload) });
      }
    } catch (error) {
      return change({ error: String(error) });
    }
    return [];
  }
  let preview: DomPlugin | undefined,
    previous: unknown,
    previousIndex = -1;
  const plugin: Plugin<Effect> = {
    handle(e, dispatch) {
      if (e.type === "close") {
        dialog.close();
        return;
      }
      if (e.type === "download") {
        const { filename, source } = e.data as ReturnType<typeof exportTurn>;
        const a = document.createElement("a");
        a.download = filename;
        a.href = URL.createObjectURL(
          new Blob([source], { type: "text/plain" }),
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return;
      }
      const s = local.getState();
      const doc = root.querySelector("iframe")!.contentDocument;
      if (!doc?.body) return;
      try {
        const state = parse(s.state);
        const component = viewOf(
          captures[s.index].subject as Parameters<typeof viewOf>[0],
        );
        if (preview && previousIndex === s.index && component?.diff) {
          preview.update(doc.body, component.diff(previous, state));
          previous = state;
          return;
        }
        preview?.dispose();
        preview = undefined;
        previousIndex = s.index;
        previous = state;
        doc.body.replaceChildren();
        if (!component?.render) {
          doc.body.textContent =
            "No template. Run a message to inspect the handler.";
          return;
        }
        preview = new DomPlugin({ document: doc });
        preview.bindState(() => previous);
        preview.init((message) =>
          dispatch({ id: "interact", payload: message }),
        );
        preview.mount(doc.body, component);
      } catch (error) {
        preview?.dispose();
        preview = undefined;
        doc.body.textContent = "Preview unavailable. " + String(error);
      }
    },
    dispose() {
      preview?.dispose();
    },
  };
  const local = createStorePlugin(start, { maxHistory: 0 });
  const app = createApp<State>({
    app: playground,
    plugins: { store: local, dom: new DomPlugin(), lab: plugin },
  });
  app.perform(
    DomPlugin.mount(root, {
      ...view,
      render: () => view.render(present(start)),
    }),
  );
  const frame = root.querySelector("iframe")!;
  frame.onload = () => {
    const doc = frame.contentDocument!;
    doc.addEventListener("submit", (event) => event.preventDefault(), true);
    doc.addEventListener(
      "click",
      (event) => {
        if ((event.target as Element)?.closest?.("a")) event.preventDefault();
      },
      true,
    );
    const style = doc.createElement("style");
    style.textContent =
      [...document.querySelectorAll("style")]
        .map((s) => s.textContent)
        .join("\n") +
      "\nbody{display:block;height:auto}.dialog{max-height:95vh}";
    doc.head.append(style);
    app.perform(lab("preview"));
  };
  frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><body></body>`;
  function close() {
    dialog.onclose = null;
    frame.onload = null;
    app.dispose();
    host.remove();
  }
  // Keyboard shortcuts in the inspected app must not handle lab edits.
  for (const name of ["keydown", "keyup", "click", "input", "change"])
    host.addEventListener(name, (e) => e.stopPropagation());
  dialog.onclose = close;
  dialog.showModal();
  return close;
}
