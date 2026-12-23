import { viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { listing } from "../scripts/highlight.ts";
import type { FlowStep } from "../scripts/diagrams.ts";
import type { DemoPatchGroup } from "../scripts/page.ts";
import { mountComponent } from "../shared/mount.ts";
import { sectionRouter } from "./section-router.ts";
import { revealSection } from "./outline.ts";
import { animation } from "./animation.ts";
import flow from "./flow.pavlus";
import patches from "./patches.pavlus";

const outline = document.getElementById("menu");
if (outline) {
  const links = outline.querySelectorAll<HTMLAnchorElement>('a[href^="#"]');
  const topics = document.querySelector(".section-links");
  const overview = topics?.querySelector("a");
  const compiler = topics?.querySelector('a[href$="#part1"]');
  function select(link: Element | null | undefined, active: boolean) {
    link?.classList.toggle("on", active);
    if (active) link?.setAttribute("aria-current", "page");
    else link?.removeAttribute("aria-current");
  }
  sectionRouter((hash) => {
    const target = document.getElementById(hash.slice(1));
    const engine = !!target?.closest("#part1, section.example");
    select(overview, !engine);
    select(compiler, engine);
    for (const link of links) {
      if (link.hash === hash) {
        link.setAttribute("aria-current", "location");
        revealSection(link);
      } else link.removeAttribute("aria-current");
    }
  });
}

// Each lab owns its keyboard shortcuts and timeline. Let the row walkthroughs
// grow with their controls and results while the diagram keeps a fixed stage.
for (const frame of document.querySelectorAll<HTMLIFrameElement>(
  ".compiler-lab iframe",
)) {
  const resize = new ResizeObserver(([entry]) => {
    const border = frame.offsetHeight - frame.clientHeight;
    frame.style.height =
      Math.ceil(entry.borderBoxSize[0].blockSize) + border + "px";
  });
  function fit() {
    resize.disconnect();
    const shell = frame.contentDocument?.querySelector("main.shell");
    if (shell) resize.observe(shell, { box: "border-box" });
  }
  frame.addEventListener("load", fit);
  fit();
}

const data: Record<string, DemoPatchGroup[]> = JSON.parse(
  document.getElementById("steps-data")?.textContent ?? "{}",
);
for (const el of document.querySelectorAll<HTMLElement>("[data-example]")) {
  const example = el.dataset.example!;
  const steps = data[example];
  const view = viewOf(patches, {
    select({ step }: { step: number }) {
      const choices = steps.map(({ label }, index) => ({
        index,
        label,
        active: index === step,
        selected: String(index === step),
      }));
      return {
        example,
        choices,
        label: steps[step].label,
        tokens: listing("JSON", steps[step].json),
      };
    },
  });
  mountComponent(el, { step: 0 }, view!, (msg) =>
    msg.id === "choose" ? [store.set("step", Number(msg.payload))] : [],
  );
}

type Player = { step: number; playing: boolean };
const steps: FlowStep[] = JSON.parse(
  document.getElementById("flow-steps")!.textContent!,
);
const view = viewOf(flow, {
  select({ step, playing }: Player) {
    const { phase, label, caption } = steps[step];
    return {
      phase,
      label,
      caption,
      control: playing ? "⏸ Pause" : "▶ Play",
      counter: `Step ${step + 1} / ${steps.length}`,
    };
  },
});

mountComponent(
  document.getElementById("flow-controls")!,
  { step: 0, playing: false },
  view!,
  (msg, { step, playing }) => {
    const advance = (step + 1) % steps.length;
    const stop = time.cancel("flow");
    switch (msg.id) {
      case "toggle":
        return playing
          ? [store.set("playing", false), stop]
          : [
              store.merge({ step: advance, playing: true }),
              time.setInterval("flow", 1800, "tick"),
            ];
      case "tick":
        return playing ? [store.set("step", advance)] : [];
      case "next":
      case "previous":
      case "jump": {
        const index =
          msg.id === "jump"
            ? Number(msg.payload)
            : msg.id === "next"
              ? advance
              : (step + steps.length - 1) % steps.length;
        return [store.merge({ step: index, playing: false }), stop];
      }
      default:
        return [];
    }
  },
  ["animation", animation(steps)],
);
