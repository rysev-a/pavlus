import { viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import type { Tour } from "../scripts/devtools.ts";
import { listing } from "../scripts/highlight.ts";
import { mountComponent } from "../shared/mount.ts";
import template from "./trace-map.pavlus";

const tours: Record<string, Tour[]> = JSON.parse(
  document.getElementById("debug-tours")!.textContent!,
);
const initial = { mode: 0, step: 0, playing: false, anchor: -1 };
const coord = (cell: number) => [
  (cell % 3) * 100 + 50,
  Math.floor(cell / 3) * 100 + 50,
];
const number = (index: number) => String(index + 1).padStart(2, "0");

// The centre of a card is (50,50) within its cell. Use the same coordinates
// for the HTML controls and SVG connectors as the page resizes.
function wire(start: number, end: number) {
  const [x, y] = coord(start);
  const [u, v] = coord(end);
  if (y === v) {
    const direction = Math.sign(u - x);
    const edge = u - direction * 42;
    return {
      path: `M${x + 42 * direction} ${y}H${edge}`,
      tip: `M${edge} ${v}l${-3 * direction} -4v8Z`,
    };
  }
  return {
    path: `M${x} ${y + 34} V${y + 50} H${u} V${v - 34}`,
    tip: `M${u} ${v - 34}l-1.6 -7h3.2Z`,
  };
}

// A tour is a small, ordered subset of a recording. Follow the longest
// continuation, breaking ties in display order, as in the panel.
function branch(stops: Tour["stops"], step: number) {
  function below(parent: number): number[] {
    let best: number[] = [];
    stops.forEach(({ from }, index) => {
      if (from !== parent || stops[index].registration) return;
      const path = below(index);
      if (path.length > best.length) best = path;
    });
    return [parent, ...best];
  }
  const path = below(step);
  let parent = stops[step].from;
  while (parent !== undefined) {
    path.unshift(parent);
    parent = stops[parent].from;
  }
  return path;
}

for (const element of document.querySelectorAll<HTMLElement>("[data-tour]")) {
  const modes = tours[element.dataset.tour!];
  const sequence = ({ mode, anchor }: typeof initial) => {
    const { stops } = modes[mode];
    return anchor >= 0 ? branch(stops, anchor) : stops.map((_, i) => i);
  };
  const view = viewOf(template, {
    select(state: typeof initial) {
      const { mode, step, playing, anchor } = state;
      const { name, stops } = modes[mode];
      const current = stops[step];
      const path = sequence(state);
      const last = step === path.at(-1);
      const height =
        (1 + Math.floor(Math.max(...stops.map((s) => s.cell)) / 3)) * 100;
      return {
        name,
        size: `--map-height:${height}px`,
        bounds: `0 0 300 ${height}`,
        modes: modes.map(({ name }, index) => ({
          name,
          index,
          pressed: String(index === mode),
        })),
        nodes: stops.map(
          ({ cell, role, label, tone, from, registration }, index) => {
            const [x, y] = coord(cell);
            return {
              index,
              number: number(index),
              role,
              label,
              tone,
              parent:
                from === undefined
                  ? ""
                  : (registration ? "Registered by " : "From ") + number(from),
              selected: String(index === step),
              dim: !path.includes(index),
              position: `left:${(x - 42) / 3}%;top:${y - 34}px`,
            };
          },
        ),
        wires: stops.flatMap(({ cell, from, registration }, index) =>
          from === undefined
            ? []
            : [
                {
                  index,
                  ...wire(stops[from].cell, cell),
                  registration: !!registration,
                  selected: index === step,
                  dim: !path.includes(index),
                },
              ],
        ),
        first: step === path[0],
        last,
        single: path.length === 1,
        position: path.indexOf(step) + 1 + " / " + path.length,
        play: playing ? "Pause" : last ? "Replay" : "Play",
        icon: playing ? "M3 2h4v12H3zm6 0h4v12H9z" : "M3 1l12 7-12 7z",
        branching: element.dataset.tour !== "board",
        isolated: String(anchor >= 0),
        role: current.role,
        label: current.label,
        detail: current.detail,
        tokens: listing("JSON", JSON.stringify(current.data, null, 2)),
      };
    },
  })!;
  mountComponent(
    element,
    initial,
    view,
    ({ id, payload }, state) => {
      const path = sequence(state);
      const at = path.indexOf(state.step);
      const move = (change: Partial<typeof initial>, play = false) => [
        time.cancel("play"),
        store.merge({ ...change, playing: play }),
        ...(play ? [time.setTimeout("play", 3100, "tick")] : []),
      ];
      switch (id) {
        case "choose":
          return move({ ...initial, mode: Number(payload) });
        case "isolate":
          return move({ anchor: state.anchor >= 0 ? -1 : state.step });
        case "select":
          return move({
            step: Number(payload),
            anchor: state.anchor >= 0 ? Number(payload) : -1,
          });
        case "previous":
          return move({ step: path[Math.max(0, at - 1)] });
        case "next":
        case "tick":
          if (id === "tick" && !state.playing) return [];
          return move(
            { step: path[Math.min(path.length - 1, at + 1)] },
            id === "tick" && at + 2 < path.length,
          );
        case "toggle":
          return move(
            { step: at === path.length - 1 ? path[0] : state.step },
            !state.playing,
          );
        default:
          return [];
      }
    },
    [
      "inspector",
      {
        handle(effect) {
          if (effect.type === "painted")
            element.querySelector("pre")?.scrollTo(0, 0);
        },
      },
    ],
  );
}
