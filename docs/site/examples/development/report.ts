import type { AppFn, Plugin } from "@pavlus/client";
import type { Count } from "./counter.ts";

export function withReport(counter: AppFn<Count>): AppFn<Count> {
  return (message, state) => {
    if (message.id === "report")
      return [{ plugin: "report", type: "write", count: state.count }];
    return counter(message, state);
  };
}

type Report = { plugin: "report"; type: "write"; count: number };

export function createReportPlugin(write: (n: number) => void): Plugin<Report> {
  return {
    handle(effect) {
      write(effect.count);
    },
  };
}
