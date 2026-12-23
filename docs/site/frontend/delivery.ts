import "./sort-timings.ts";
import "./snapshot.ts";
import { viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { sourceTokens } from "../scripts/highlight.ts";
import type { Traces } from "../scripts/rust.ts";
import { mountComponent } from "../shared/mount.ts";
import template from "./delivery.pavlus";

const traces: Traces = JSON.parse(
  document.getElementById("traces")!.textContent!,
);

const initial = { mode: 0, step: 0, source: false, playing: false };
const view = viewOf(template, {
  select({ mode, step, source, playing }: typeof initial) {
    const { app, server, steps } = traces[mode];
    const current = steps[step];
    const last = step === steps.length - 1;
    return {
      app,
      server,
      modes: traces.map(({ label }, index) => ({
        index,
        label,
        pressed: String(index === mode),
      })),
      steps: steps.map(({ label, direction }, index) => ({
        index,
        label,
        direction,
        number: String(index + 1).padStart(2, "0"),
        pressed: String(index === step),
      })),
      kind: current.kind,
      captions: steps.map(({ title, detail }, index) => ({
        index,
        title,
        detail,
        hidden: String(step !== index),
      })),
      first: step === 0,
      last,
      count: step + 1 + " / " + steps.length,
      play: playing ? "Pause" : last ? "Replay" : "Play",
      icon: playing ? "M3 2h4v12H3zm6 0h4v12H9z" : "M3 1l12 7-12 7z",
      exampleOn: String(!source),
      sourceOn: String(source),
      lines: sourceTokens(
        source
          ? current.source.file
          : current.example.trimStart().startsWith("{")
            ? "JSON"
            : "trace",
        source ? current.source.code : current.example,
      ).map((line, index) => ({
        index,
        tokens: line.map(({ c, t }, index) => ({
          index,
          kind: c ? "tk-" + c : "",
          text: t,
        })),
      })),
      file: source
        ? current.source.file
        : "Illustrative trace · … marks omitted data",
    };
  },
})!;

mountComponent(
  document.getElementById("delivery")!,
  initial,
  view,
  (msg, state) => {
    const { mode, step, playing } = state;
    const last = traces[mode].steps.length - 1;
    const cancel = time.cancel("play");
    const stop = (change: Partial<typeof initial>) => [
      cancel,
      store.merge({ ...change, playing: false }),
    ];

    switch (msg.id) {
      case "mode":
        return stop({ mode: Number(msg.payload), step: 0 });
      case "select":
        return stop({ step: Number(msg.payload) });
      case "previous":
        return stop({ step: Math.max(0, step - 1) });
      case "next":
        return stop({ step: Math.min(last, step + 1) });
      case "source":
      case "example":
        return stop({ source: msg.id === "source" });
      case "toggle":
        if (playing) return stop({});
        return [
          store.merge({ step: step === last ? 0 : step, playing: true }),
          time.setInterval("play", 4200, "tick"),
        ];
      case "tick":
        if (!playing) return [];
        return step + 1 === last
          ? stop({ step: last })
          : [store.set("step", step + 1)];
      default:
        return [];
    }
  },
);
