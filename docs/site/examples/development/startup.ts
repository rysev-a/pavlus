import { Engine, type Plugin } from "@pavlus/core";

export function startup(fail: boolean) {
  const calls: string[] = [];
  const source: Plugin = {
    init(dispatch) {
      calls.push("source.init()");
      dispatch({ id: "online" });
    },
    handle() {},
    dispose() {
      calls.push("source.dispose()");
    },
  };
  const log: Plugin = {
    init() {
      calls.push("log.init()");
      if (fail) throw new Error("Log unavailable");
    },
    handle(effect) {
      calls.push(`log.write("${effect.value}")`);
    },
    dispose() {
      calls.push("log.dispose()");
    },
  };
  const engine = new Engine(
    ({ id }) => [{ plugin: "log", type: "write", value: id }],
    { source, log },
  );

  try {
    engine.start({ id: "ready" });
    return { calls: [...calls] };
  } catch (error) {
    return { calls: [...calls], error: (error as Error).message };
  }
}
