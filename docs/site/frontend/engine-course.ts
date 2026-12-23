import type { AppFn, Effect, Plugin } from "@pavlus/client";
import { routerEffector as router } from "@pavlus/client/plugins/router";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { programs } from "../examples/development/engine-course.ts";
import { tsTokens } from "../scripts/highlight.ts";
import { lessons } from "./engine-steps.ts";

// Verified by running every complete file under Node in engine-course.test.ts.
const expected = [
  "5",
  "5",
  '[{"plugin":"store","type":"set","value":5}]\n4',
  "2 checks passed",
  "5",
  "screen 5",
  "screen 5\nscreen 6",
  "screen 5\nscreen 6",
  "screen 5\nscreen 6",
  "screen 5\nstore 6",
  "screen 6\nstore 6",
  "source starts\nscreen starts\nscreen 5",
  "screen 7\nscreen 8",
  "screen 9",
  "screen 8",
  "screen 8\nscreen 7",
];
if (lessons.length !== programs.length || lessons.length !== expected.length)
  throw new Error("Every framework lesson needs a file and an expected output");

// Match unchanged lines in order. A set of strings would hide repeated edits
// such as the second dispatch of the same message.
function edits(previous: string, source: string) {
  const a = previous.split("\n");
  const b = source.split("\n");
  const match = Array.from(
    { length: a.length + 1 },
    () => new Uint16Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      match[i][j] =
        a[i] === b[j]
          ? 1 + match[i + 1][j + 1]
          : Math.max(match[i + 1][j], match[i][j + 1]);
  const added = b.map((line) => !!line.trim());
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      added[j++] = false;
      i++;
    } else if (match[i + 1][j] >= match[i][j + 1]) i++;
    else j++;
  }
  return added;
}

const options = lessons.map(({ title }, index) => ({
  title,
  index,
  anchor: "build-" + (index + 1),
}));
export const initialCourse = {
  step: 0,
  line: 0,
  full: false,
  copy: "Copy file",
};
type State = typeof initialCourse;

function linesFor(step: number) {
  const added = edits(programs[step - 1] ?? "", programs[step]);
  return tsTokens(programs[step]).map((tokens, index) => ({
    number: index + 1,
    added: added[index],
    tokens: tokens.map(({ t, c }, index) => ({
      index,
      text: t,
      kind: c ? "tk-" + c : "",
    })),
  }));
}

export function courseView() {
  const cache = new Map<number, ReturnType<typeof linesFor>>();
  return ({ step, line, full, copy }: State) => {
    if (!cache.has(step)) cache.set(step, linesFor(step));
    const lines = cache.get(step)!;
    return {
      ...lessons[step],
      full,
      copy,
      lines: lines.map((row) => ({ ...row, active: row.number === line })),
      points: lessons[step].points.map(({ at, tip }) => {
        const source = programs[step];
        const start = source.indexOf(at);
        if (start === -1 || source.indexOf(at, start + 1) !== -1)
          throw Error(
            "Check line reference for step " + (step + 1) + " at " + at,
          );
        const number = source.slice(0, start).split("\n").length;
        return { number, tip, pressed: String(number === line) };
      }),
      options: options.map((item) => ({
        ...item,
        selected: item.index === step,
      })),
      current: step + 1,
      total: lessons.length,
      previous: step - 1,
      next: step + 1,
      first: step === 0,
      last: step === lessons.length - 1,
      long: lines.length > 14,
      expanded: String(full),
      result: expected[step],
    };
  };
}

export const course: AppFn<State> = ({ id, payload, event }, state) => {
  switch (id) {
    case "choose": {
      const option = options[Number(payload ?? event?.value)];
      return option ? [router.navigate("#" + option.anchor)] : [];
    }
    case "open": {
      const step = Number(payload);
      if (!options[step] || step === state.step) return [];
      return [store.merge({ ...initialCourse, step })];
    }
    case "expand":
      return [store.set("full", !state.full)];
    case "inspect":
      return [
        store.merge({
          line: Number(payload) === state.line ? 0 : Number(payload),
          full: false,
        }),
      ];
    case "copy":
      return [{ plugin: "course", type: "copy", step: state.step }];
    case "copied":
      return payload === state.step ? [store.set("copy", "Copied")] : [];
    case "failed":
      return payload === state.step
        ? [store.set("copy", "Select and copy")]
        : [];
    default:
      return [];
  }
};

export function courseScreen(root: HTMLElement): Plugin<Effect> {
  const code = () => root.querySelector<HTMLElement>(".course-file pre")!;
  return {
    handle(effect, dispatch) {
      if (effect.type === "painted") {
        const before = effect.prev as State,
          after = effect.next as State;
        if (
          before.step !== after.step ||
          before.full !== after.full ||
          before.line !== after.line
        ) {
          const pre = code();
          const focus =
            pre.querySelector<HTMLElement>(".active") ??
            pre.querySelector<HTMLElement>(".added");
          pre.scrollTop =
            after.full || !focus ? 0 : Math.max(0, focus.offsetTop - 48);
          if (
            before.step === after.step &&
            before.line !== after.line &&
            after.line
          )
            pre.querySelector(".active")?.scrollIntoView({ block: "nearest" });
        }
      } else if (effect.type === "copy") {
        const step = Number(effect.step);
        const fallback = () => {
          if (root.querySelector("select")?.value !== String(step)) return;
          window.getSelection()?.selectAllChildren(code());
          dispatch({ id: "failed", payload: step });
        };
        if (navigator.clipboard)
          navigator.clipboard
            .writeText(programs[step])
            .then(() => dispatch({ id: "copied", payload: step }), fallback);
        else fallback();
      }
    },
  };
}
