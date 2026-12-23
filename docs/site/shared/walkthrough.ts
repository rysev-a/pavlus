import {
  type AppFn,
  type Effect,
  type Message,
  type Plugin,
  type View,
  viewOf,
} from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { codeLines } from "./lab.ts";
import { mountPage } from "./mount.ts";

export type Step = {
  title: string;
  description: string;
  tab: number;
  focus?: RegExp;
};
type Demo = { steps: Step[] };
type State<D extends Demo> = {
  demo: D;
  step: number;
  tab: number;
  speed: number;
  playing: boolean;
};
type Walkthrough<C, D extends Demo> = {
  template: View;
  initial: C;
  tabs: string[];
  run: (config: C) => D | Promise<D>;
  configure: (message: Message, config: C) => C | undefined;
  display: (demo: D, step: number) => object;
  code: (
    demo: D,
    tab: number,
    step: number,
  ) => Record<string, [string, RegExp?]>;
};

function start<D extends Demo>(demo: D, speed = 1, last = false): State<D> {
  const step = last ? demo.steps.length - 1 : 0;
  return { demo, step, tab: demo.steps[step].tab, speed, playing: false };
}

const timer = (speed: number) => time.setTimeout("step", 3000 / speed, "tick");
const stop = time.cancel("step");

// The same messages drive all three labs, whether they came from the
// timeline child, a keyboard shortcut, a diagram or the timer plugin.
export function playback<D extends Demo>(
  message: Message,
  state: State<D>,
): Effect[] {
  const { demo, step, playing, speed } = state;
  const last = demo.steps.length - 1;
  function seek(index: number, play = false) {
    const at = Math.min(last, Math.max(0, index));
    const running = play && at < last;
    return [
      store.merge({ step: at, tab: demo.steps[at].tab, playing: running }),
      running ? timer(speed) : stop,
    ];
  }
  switch (message.id) {
    case "timeline.toggle":
      if (playing) return [store.merge({ playing: false }), stop];
      return seek(step === last ? 0 : step, true);
    case "timeline.stop":
      return playing ? [store.merge({ playing: false }), stop] : [];
    case "timeline.speed": {
      const value = Number(message.event?.value);
      return [
        store.merge({ speed: value }),
        ...(playing ? [timer(value)] : []),
      ];
    }
    case "timeline.scrub":
      return seek(Number(message.event?.value) - 1);
    case "tick":
      return playing ? seek(step + 1, true) : [];
    case "back":
      return seek(step - 1);
    case "forward":
      return seek(step + 1);
    case "finish":
      return seek(step === last ? 0 : last);
    case "last":
      return seek(last);
    case "seek":
      return seek(Number(message.payload));
    case "source.select":
      return [
        store.merge({ tab: Number(message.payload), playing: false }),
        stop,
      ];
    default:
      return [];
  }
}

export async function walkthrough<C, D extends Demo & { config: C }>(
  lab: Walkthrough<C, D>,
) {
  type Model = State<D> & { config: C };
  // A pause or speed change should leave the entire listing untouched.
  const listings = new Map<
    string,
    { source: string; focus?: RegExp; lines: ReturnType<typeof codeLines> }
  >();
  function sources({ demo, tab, step }: Model) {
    const panes: Record<string, ReturnType<typeof codeLines>> = {};
    for (const [id, [source, focus]] of Object.entries(
      lab.code(demo, tab, step),
    )) {
      const previous = listings.get(id);
      if (previous?.source === source && previous.focus === focus)
        panes[id] = previous.lines;
      else {
        const lines = codeLines(source, lab.tabs[tab], focus);
        listings.set(id, { source, focus, lines });
        panes[id] = lines;
      }
    }
    return panes;
  }
  const view = viewOf(lab.template, {
    select(state: Model) {
      const { demo, step, tab, playing } = state;
      const { title, description } = demo.steps[step];
      const total = demo.steps.length;
      const count = `${step + 1} / ${total}`;
      return {
        ...lab.display(demo, step),
        pending: state.config !== demo.config,
        ...sources(state),
        timeline: {
          title,
          description,
          playing,
          count,
          total,
          position: step + 1,
          captions: demo.steps.map((s, index) => ({ ...s, index })),
          summary: count + " · " + title,
          label: playing ? "Pause" : step === total - 1 ? "Replay" : "Play",
        },
        tabs: lab.tabs.map((name, index) => ({
          name,
          index,
          selected: String(tab === index),
        })),
      };
    },
  })!;
  const handle: AppFn<Model> = (message, state) => {
    if (message.id === "ready") {
      const { demo, last } = message.payload as { demo: D; last: boolean };
      return [
        store.set({ ...start(demo, state.speed, last), config: demo.config }),
      ];
    }
    const config = lab.configure(message, state.config);
    if (config)
      return [
        stop,
        store.merge({ config, playing: false }),
        { plugin: "lab", type: "run", config, last: message.id === "value" },
      ];
    return playback(message, state);
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  // Only rebuild the detached demonstration DOM when its inputs change.
  // A step change reuses the captured frames, even for the 10,000-row case.
  let positions: number[] = [];
  let pending: C;
  const labPlugin: Plugin<Effect> = {
    init(dispatch) {
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.hidden) dispatch({ id: "timeline.stop" });
        },
        { signal },
      );
      document.addEventListener(
        "keydown",
        (event) => {
          const target = event.target as Element;
          if (
            event.altKey ||
            event.metaKey ||
            event.ctrlKey ||
            target.matches("input,select,textarea")
          )
            return;
          if (event.key === "ArrowRight") dispatch({ id: "forward" });
          else if (event.key === "ArrowLeft") dispatch({ id: "back" });
          else if (event.key === " " && !target.closest("a,button"))
            dispatch({ id: "timeline.toggle" });
          else return;
          event.preventDefault();
        },
        { signal },
      );
    },
    handle(effect, dispatch) {
      if (effect.type === "run") {
        const config = effect.config as C;
        pending = config;
        const ready = (demo: D) => {
          // A reply from a previous selection cannot overwrite the active one.
          if (!signal.aborted && pending === config)
            dispatch({ id: "ready", payload: { demo, last: effect.last } });
        };
        const demo = lab.run(config);
        if (demo instanceof Promise) void demo.then(ready);
        else ready(demo);
        return;
      }
      if (effect.type === "measure") {
        positions = Array.from(
          document.querySelectorAll(".original"),
          (n) => n.getBoundingClientRect().top,
        );
        return;
      }
      const { step, demo, tab } = effect.next as Model;
      const prev = effect.prev as Model | undefined;
      if (prev?.demo === demo && prev.step === step && prev.tab === tab) return;
      for (const host of document.querySelectorAll<HTMLElement>(
        "[data-listing]",
      )) {
        const active = host.querySelector<HTMLElement>(".focus");
        host.scrollTop = active ? active.offsetTop - host.clientHeight / 4 : 0;
        host.scrollLeft = 0;
      }
      if (
        positions.length &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        document.querySelectorAll(".original").forEach((node, i) => {
          const dy = positions[i] - node.getBoundingClientRect().top;
          if (dy)
            node.animate(
              [{ transform: `translateY(${dy}px)` }, { transform: "none" }],
              { duration: 320, easing: "ease-out" },
            );
        });
      }
    },
    dispose() {
      listeners.abort();
    },
  };
  const initial = await lab.run(lab.initial);
  mountPage<Model>({ ...start(initial), config: lab.initial }, view, handle, [
    "lab",
    labPlugin,
  ]);
}
