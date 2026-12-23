import { type EngineHandle, type Patch, viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { openBook } from "../examples/reading-list/start.ts";
import { pavlusTokens, tsTokens } from "../scripts/highlight.ts";
import { mountComponent } from "../shared/mount.ts";
import template from "./intro.pavlus";

const trace = [
  [
    "Message",
    "The click gets a name",
    "The template names this click toggle. The DOM plugin sends a message to the core, which calls your handler with the message and current state.",
    "button(@click=toggle) {action}",
    "M4 4h16v12H9l-5 4zM8 8h8m-8 4h5",
  ],
  [
    "Effect",
    "The handler makes a decision",
    "An effect is an instruction for a plugin. This one asks the store to flip the read flag and send a paint message when it changes.",
    'store.set("read", !state.read, { onSuccess: "paint" })',
    "M13 2 4 14h7l-1 8 10-13h-8z",
  ],
  [
    "Store",
    "The store changes the state",
    "The store creates the next state and sends both snapshots back in the payload of the paint message.",
    "const { prev, next } = message.payload",
    "M4 5a8 3 0 1 0 16 0a8 3 0 1 0-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0",
  ],
  [
    "Paint",
    "The DOM plugin updates the page",
    "The compiler builds a diff function from your template. The handler passes both snapshots to it and returns the resulting edits as a DOM effect.",
    "DomPlugin.update(view.diff(prev, next))",
    "M3 4h18v14H3zM3 9h18M8 21h8M12 18v3",
  ],
].map(([name, title, description, code, icon], index) => ({
  name,
  title,
  description,
  icon,
  index,
  tokens: (index ? tsTokens : pavlusTokens)(code)[0].map(({ t, c }, index) => ({
    index,
    text: t,
    kind: c ? "tk-" + c : "",
  })),
}));

type State = { phase: number; read: boolean; outputs: string[] };
const initial: State = { phase: 0, read: false, outputs: [] };
const view = viewOf(template, {
  select({ phase, read, outputs }: State) {
    return {
      phases: trace.map((item) => ({
        ...item,
        pressed: String(phase === item.index),
        hidden: String(phase !== item.index),
      })),
      stateLabel: "read = " + read,
      prompt: outputs.length
        ? "Choose a step to inspect this click. Use the book’s button to reverse it."
        : "Click Mark read to see what the app sends.",
      result: outputs[phase] ?? "Waiting for the first click",
    };
  },
})!;

export function introduction(root: Element) {
  let book: EngineHandle | undefined;
  mountComponent(
    root,
    initial,
    view,
    (msg) => {
      switch (msg.id) {
        case "inspect":
          return [store.set("phase", Number(msg.payload))];
        case "restart":
          return [store.set(initial), { plugin: "book", type: "restart" }];
        case "observed":
          return [store.merge(msg.payload as Pick<State, "read" | "outputs">)];
        default:
          return [];
      }
    },
    ["book", {
      handle(effect, dispatch) {
        if (effect.type === "painted") {
          const state = effect.next as State;
          if (
            state.outputs.length &&
            state.outputs !== (effect.prev as State).outputs &&
            !matchMedia("(prefers-reduced-motion: reduce)").matches
          ) {
            root
              .querySelectorAll("[data-phase]")
              .forEach((el, i) =>
                el.animate(
                  [
                    { transform: "translateY(0)" },
                    { transform: "translateY(-5px)" },
                    { transform: "translateY(0)" },
                  ],
                  { duration: 360, delay: i * 160 },
                ),
              );
          }
        }
        if (effect.type !== "mounted" && effect.type !== "restart") return;
        book?.dispose();
        const target = root.querySelector("#app")!;
        target.replaceChildren();
        let request: string[] = [];
        book = openBook(target, (message, effects) => {
          if (message.id === "toggle")
            request = [JSON.stringify(message), JSON.stringify(effects[0])];
          if (message.id !== "paint") return;
          const { prev, next } = message.payload as {
            prev: { read: boolean };
            next: { read: boolean };
          };
          const patches = effects[0].patches as Patch[];
          const outputs = [
            ...request,
            `read   ${prev.read} → ${next.read}`,
            patches.map((p) => JSON.stringify(p)).join("\n"),
          ];
          dispatch({ id: "observed", payload: { read: next.read, outputs } });
        });
      },
      dispose() {
        book?.dispose();
      },
    }],
  );
}
