import { type AppFn, viewOf } from "@pavlus/client";
import {
  createRouterPlugin,
  type Location,
  routerEffector as router,
} from "@pavlus/client/plugins/router";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import "./details.css";
import { TemplateError } from "../../../../framework/client/src/template/errors.ts";
import { LESSONS, type Lesson } from "../app/lessons.ts";
import { PHASES, type Tour, tourOf } from "../app/tour.ts";
import { VIEWS } from "../app/views/mod.ts";
import template from "./details.pavlus";
import { diagramStage } from "./diagram-stage.ts";
import { mountPage } from "../../shared/mount.ts";

const SPEEDS = [0.5, 1, 2, 4];
type Draft = { template: string; state: string; next: string; error: string };
export type Details = {
  view: number;
  step: number;
  speed: number;
  playing: boolean;
  tour: Tour;
  own: Tour | null;
  draft: Draft | null;
};

/** The parts of a lesson the timeline names: parse, reads, code, each run. */
function chapters(t: Tour): { title: string; at: number; n: number }[] {
  const out: { title: string; at: number; n: number }[] = [];
  t.steps.forEach((s, i) => {
    const title =
      s.phase === "run"
        ? t.lesson.changes.length > 1
          ? `Run ${s.scene!.change + 1}`
          : "Run"
        : s.id.startsWith("child:")
          ? "Child"
          : s.phase === "reads"
            ? "Reads"
            : s.phase === "code"
              ? "Code"
              : "Parse";
    const last = out[out.length - 1];
    if (last?.title === title) last.n++;
    else out.push({ title, at: i, n: 1 });
  });
  return out;
}

function nextIdea({ tour, step }: Details) {
  return tour.steps.findIndex((s, i) => i > step && s.key);
}
function display(state: Details) {
  const { tour, step: at, view, speed, playing, draft, own } = state;
  const step = tour.steps[at];
  const max = tour.steps.length - 1;
  const lessons = own ? [...LESSONS, own.lesson] : LESSONS;
  return {
    draft,
    step,
    at,
    max,
    position: `${at + 1} / ${max + 1}`,
    phase: PHASES.find((p) => p.id === step.phase)!.title,
    start: at === 0,
    end: at === max && (tour.lesson === LESSONS.at(-1) || tour === own),
    speed: speed === 0.5 ? "½×" : speed + "×",
    playLabel: playing ? "Pause" : "Play",
    playIcon: playing ? "❚❚" : "▶",
    noIdea: nextIdea(state) < 0,
    diagram: VIEWS[view],
    diagrams: VIEWS.map((v, index) => ({
      ...v,
      id: "tab-" + v.id,
      index,
      selected: String(index === view),
    })),
    lessons: lessons.map((l, index) => ({
      id: "lesson-" + l.id,
      index,
      title: l.title,
      active: l === tour.lesson,
      current: String(l === tour.lesson),
      number: l.id === "own" ? "✎" : index + 1,
    })),
    chapters: chapters(tour).map((ch) => ({
      ...ch,
      style: "flex:" + ch.n,
      active: at >= ch.at && at < ch.at + ch.n,
      ticks: tour.steps.slice(ch.at, ch.at + ch.n).map((s, i) => {
        const number = ch.at + i;
        return {
          number,
          css:
            "p-" +
            s.phase +
            (number <= at ? " is-past" : "") +
            (number === at ? " is-here" : "") +
            (s.key ? " is-key" : ""),
        };
      }),
    })),
  };
}

function json(input: string, what: string): Record<string, unknown> {
  try {
    const v = JSON.parse(input);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch (e) {
    throw new Error(`${what} is not valid JSON: ${(e as Error).message}`);
  }
  throw new Error(`${what} must be an object, like { "name": "Ann" }`);
}

function compileDraft(draft: Draft, base: Lesson) {
  const { template } = draft;
  const state = json(draft.state, "The first state");
  const next = json(draft.next, "The next state");
  const rows = template.split("\n").filter((x) => x.trim()).length;

  const own: Lesson = {
    id: "own",
    title: "Your template",
    about: "",
    file: "own.pavlus",
    template,
    children: base.children?.filter((ch) =>
      new RegExp(`^import\\s+${ch.local}\\s`, "m").test(template),
    ),
    state,
    changes: [{ label: "your change", next, fine: true }],
    fine: rows <= 4 ? template.split("\n").map((_, i) => i + 1) : [],
    slow: rows <= 4,
    climb: rows > 2,
    keys: {},
  };
  const missing = [...template.matchAll(/^import\s+(\w+)\s/gm)]
    .map((m) => m[1])
    .find((x) => !own.children?.some((ch) => ch.local === x));
  if (missing)
    throw new Error(
      `There is no template for ${missing} here. Start from lesson 9 or 10 to use their child.`,
    );

  return tourOf(own);
}

function hashOf({ tour, view, step }: Details) {
  return `#${VIEWS[view].id}-${tour.lesson.id}-${step + 1}`;
}
function route(hash: string, current?: Details) {
  const [diagram, lesson, n] = hash.slice(1).split("-");
  const index = VIEWS.findIndex((v) => v.id === diagram);
  const view = index < 0 ? (current?.view ?? 0) : index;
  const target = LESSONS.find((l) => l.id === lesson);
  const tour =
    lesson === "own" && current?.own
      ? current.own
      : target && target !== current?.tour.lesson
        ? tourOf(target)
        : (current?.tour ?? tourOf(LESSONS[0]));
  const step = Math.min(
    tour.steps.length - 1,
    Math.max(0, (Math.trunc(Number(n)) || 1) - 1),
  );
  return { tour, view, step };
}
const stop = time.cancel("tour");
function animate({ tour, step, playing, speed }: Details) {
  const s = tour.steps[step];
  const length = (s.text + (s.key ?? "")).replace(/<[^>]+>/g, "").length;
  return playing
    ? time.setTimeout("tour", (1500 + length * 26) / speed, "tick")
    : stop;
}
export const handleDetails: AppFn<Details> = (
  { id, payload, event },
  state,
) => {
  const { step, tour, own, playing, speed, draft } = state;
  const current = LESSONS.indexOf(tour.lesson);
  const end = tour.steps.length - 1;
  function show(update: Partial<Details>) {
    const next = { ...state, ...update };
    return [
      store.set(next),
      router.navigate(hashOf(next), { replace: true }),
      animate(next),
    ];
  }
  function lesson(index: number) {
    const chosen = LESSONS[index];
    const target = chosen
      ? chosen === tour.lesson
        ? tour
        : tourOf(chosen)
      : own;
    return target ? show({ tour: target, step: 0 }) : [];
  }
  function go(n: number) {
    return show({ step: Math.max(0, Math.min(end, n)) });
  }
  switch (id) {
    case "mounted":
      return [router.listen("route")];
    case "route": {
      const hash = (payload as Location).hash;
      return hash === hashOf(state)
        ? []
        : show({ ...route(hash, state), playing: false });
    }
    case "view":
      return show({ view: Number(payload) });
    case "lesson":
      return lesson(Number(payload));
    case "pickLesson":
      return lesson(Number(event?.value));
    case "go":
      return go(Number(payload));
    case "scrub": {
      const target = Number(event?.value ?? payload);
      if (!Number.isInteger(target) || target < 0 || target > end) return [];
      if (target === step && !playing) return [];
      return show({ step: target, playing: false });
    }
    case "back":
      return go(step - 1);
    case "next":
      return step < end
        ? go(step + 1)
        : current >= 0 && current < LESSONS.length - 1
          ? lesson(current + 1)
          : [];
    case "idea": {
      const next = nextIdea(state);
      return next >= 0 ? go(next) : [];
    }
    case "speed":
      return show({
        speed: SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length],
      });
    case "play":
      return playing
        ? show({ playing: false })
        : show({ playing: true, step: step === end ? 0 : step + 1 });
    case "tick":
      return playing && step < end
        ? go(step + 1)
        : [store.merge({ playing: false })];
    case "write": {
      const { template, state: initial, changes } = tour.lesson;
      return [
        stop,
        store.merge({
          playing: false,
          draft: {
            template,
            state: JSON.stringify(initial, null, 2),
            next: JSON.stringify(changes[0].next, null, 2),
            error: "",
          },
        }),
      ];
    }
    case "edit":
      return [store.set(["draft", String(payload)], event?.value)];
    case "close":
      return [store.merge({ draft: null })];
    case "build": {
      if (!draft) return [];
      try {
        const built = compileDraft(draft, tour.lesson);
        return show({ tour: built, own: built, step: 0, draft: null });
      } catch (error) {
        const reason =
          error instanceof TemplateError
            ? `The parser says: ${error.message}`
            : (error as Error).message;
        return [store.set("draft.error", reason)];
      }
    }
    default:
      return [];
  }
};

mountPage<Details>(
  { ...route(location.hash), speed: 1, playing: false, own: null, draft: null },
  viewOf(template, { select: display })!,
  handleDetails,
  ["diagram", diagramStage()],
  { router: createRouterPlugin() },
);
