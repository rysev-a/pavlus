import "./trace-map.ts";
import { sectionRouter } from "./section-router.ts";
import { revealSection } from "./outline.ts";
import {
  Component,
  createApp,
  type Message,
  type Plugin,
} from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { createPavlusDebug } from "../../../framework/debug-panel/agent/pavlus-debug-agent.ts";

type State = { counter: { count: number } };

class Counter extends Component<State["counter"]> {
  increment(_message: Message, state: State["counter"]) {
    return [store.set("count", state.count + 1, { onSuccess: "paint" })];
  }
  paint(_message: Message, state: State["counter"]) {
    return [{ plugin: "counterDisplay", type: "show", value: state.count }];
  }
}
class Example extends Component<State> {
  children = {
    counter: { component: new Counter(), key: "counter", tag: "Counter" },
  };
}

// Opt the counter into inspection when the user increments or opens its dock.
function connect(output: HTMLOutputElement) {
  const display: Plugin<{
    plugin: "counterDisplay";
    type: "show";
    value: number;
  }> = {
    handle({ value }) {
      if (output.value === String(value)) return;
      output.value = String(value);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document
          .querySelectorAll(".counter-arrow")
          .forEach((arrow, index) =>
            arrow.animate(
              [{ backgroundPosition: "100% 0" }, { backgroundPosition: "0 0" }],
              { duration: 420, delay: index * 210 },
            ),
          );
      }
    },
  };
  const root = new Example();
  const debug = createPavlusDebug({
    app: root,
    name: "Pavlus site counter",
    onRestore: "counter.paint",
  });
  const plugins = {
    store: createStorePlugin({ counter: { count: 0 } }),
    counterDisplay: display,
    debug: debug.plugin,
  };
  debug.watch(plugins);
  return createApp({ app: root, plugins, onStep: debug.onStep });
}
const output = document.querySelector<HTMLOutputElement>("#count")!;
let app: ReturnType<typeof connect> | undefined;
document.querySelector("#increment")!.addEventListener("click", () => {
  app ??= connect(output);
  app.dispatch({ id: "counter.increment" });
});

const dock = document.querySelector<HTMLDetailsElement>("#counter-dock")!;
const frame = document.querySelector<HTMLIFrameElement>("#counter-panel")!;
if (location.origin === "null") {
  dock.hidden = true;
} else {
  dock.addEventListener("toggle", () => {
    if (!dock.open || frame.hasAttribute("src")) return;
    app ??= connect(output);
    // The embedded panel sends commands to its parent. Forward only
    // events from the local agent to this same-origin frame.
    window.addEventListener("message", (e) => {
      if (
        e.source === window &&
        e.origin === location.origin &&
        e.data?.source === "__pavlus_agent__"
      )
        frame.contentWindow?.postMessage(e.data, location.origin);
    });
    frame.src =
      document
        .querySelector<HTMLIFrameElement>("#board-panel")!
        .src.split("?")[0] + "?embed";
  });
}

const links = Array.from(
  document.querySelectorAll<HTMLAnchorElement>("#tools-menu a"),
);
const headings = links.map((link) => document.querySelector(link.hash)!);
let active = -1;
function markSection() {
  const index = Math.max(
    0,
    headings.findLastIndex(
      (heading) => heading.getBoundingClientRect().top <= 115,
    ),
  );
  if (active === index) return;
  links[active]?.removeAttribute("aria-current");
  links[index].setAttribute("aria-current", "location");
  revealSection(links[index]);
  active = index;
}
window.addEventListener("scroll", markSection, { passive: true });
markSection();

// The link also works as a bookmark and falls back to the installation card
// if the page is opened with scripts disabled.
const guide = document.querySelector<HTMLDialogElement>("#chrome-guide")!;
const link = document.querySelector<HTMLAnchorElement>("#chrome-link")!;
const copy = document.querySelector<HTMLButtonElement>("#copy-address")!;
function showGuide() {
  copy.textContent = "Copy";
  guide.showModal();
}
link.addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showGuide();
});
function followSetupLink() {
  if (location.hash === link.hash) showGuide();
  else if (guide.open) guide.close();
}
sectionRouter(followSetupLink);
copy.addEventListener("click", async () => {
  const address = guide.querySelector(".chrome-address code")!;
  try {
    await navigator.clipboard.writeText(address.textContent!);
    copy.textContent = "Copied";
  } catch {
    window.getSelection()?.selectAllChildren(address);
    copy.textContent = "Copy manually";
  }
});
