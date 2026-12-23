import { createApp, viewOf } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createRouterPlugin } from "@pavlus/client/plugins/router";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import source from "../../../framework/core/examples/00-engine.js?raw";
import counterView from "../examples/development/counter.pavlus";
import { startCounter } from "../examples/development/start.ts";
import { withStateAndView } from "../examples/development/state-view.ts";
import { checkInLab, initialOrder } from "./check-in-lab.ts";
import checkInView from "./check-in-lab.pavlus";
import { counterTrace } from "./counter-trace.ts";
import traceView from "./counter-trace.pavlus";
import { localizedView, mountComponent } from "../shared/mount.ts";
import {
  course,
  courseScreen,
  courseView,
  initialCourse,
} from "./engine-course.ts";
import courseTemplate from "./engine-course.pavlus";
import { engineWalk } from "./engine-walk.ts";
import { lifetimeLab } from "./lifetime-lab.ts";
import lifetimeView from "./lifetime-lab.pavlus";
import { sectionRouter } from "./section-router.ts";
import { revealSection } from "./outline.ts";
import template from "./engine-walk.pavlus";

mountComponent(
  document.querySelector("#check-in-lab")!,
  initialOrder,
  viewOf(checkInView, { select: checkInLab })!,
  ({ id }) =>
    id === "friday" || id === "saturday"
      ? [store.set("saturdayFirst", id === "saturday")]
      : [],
);

const builder = document.querySelector<HTMLElement>("#engine-course")!;
const reader = mountComponent(
  builder,
  initialCourse,
  viewOf(courseTemplate, { select: courseView() })!,
  course,
  ["course", courseScreen(builder)],
  { router: createRouterPlugin() },
);

const view = viewOf(template, { select: engineWalk(source) })!;
mountComponent(
  document.querySelector("#engine-walk")!,
  { step: 0 },
  view,
  ({ id, payload }) =>
    id === "jump" ? [store.set("step", Number(payload))] : [],
);

mountComponent(
  document.querySelector("#lifetime-lab")!,
  { selected: 1 },
  viewOf(lifetimeView, { select: lifetimeLab() })!,
  ({ id, payload }) =>
    id === "choose" ? [store.set("selected", Number(payload))] : [],
);

// The observer shows the returned list before the counter plugins run.
// The trace has its own engine, so displaying it cannot feed back into the counter.
type Trace = ReturnType<typeof counterTrace>;
const inspector = {
  view: localizedView(traceView),
  dispatch: withStateAndView<Trace>(traceView, (message, prev) =>
    message.id === "show" ? (message.payload as Trace) : prev,
  ),
};
const trace = createApp<Trace>({
  mount: "#counter-trace",
  app: inspector,
  plugins: {
    store: createStorePlugin(counterTrace("mounted", []), { maxHistory: 0 }),
    dom: new DomPlugin(),
  },
});
const counter = startCounter(
  document.querySelector("#live-counter")!,
  localizedView(counterView),
  (message, effects) => {
    trace.dispatch({ id: "show", payload: counterTrace(message.id, effects) });
  },
);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    counter.dispose();
    trace.dispose();
  });

const links =
  document.querySelectorAll<HTMLAnchorElement>('#menu a[href^="#"]');
sectionRouter((hash) => {
  const step = hash.match(/^#build-(\d+)$/);
  if (step || hash === "#build") {
    reader.dispatch({ id: "open", payload: step ? Number(step[1]) - 1 : 0 });
    hash = "#build";
  }
  // Keep old lesson links usable when the reference is folded.
  const target = document.getElementById(hash.slice(1));
  const reference = target?.closest<HTMLDetailsElement>(".core-reference");
  if (reference && !reference.open) {
    reference.open = true;
    target?.scrollIntoView();
  }
  for (const link of links) {
    if (link.hash !== (hash || "#check-in")) {
      link.removeAttribute("aria-current");
      continue;
    }
    link.setAttribute("aria-current", "location");
    revealSection(link);
  }
});
