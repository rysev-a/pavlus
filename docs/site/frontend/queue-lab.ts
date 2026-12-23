import { run as direct } from "../examples/development/routed/core/engine.js";
import { run as queued } from "../examples/development/search/engine.js";

const blocks = 100;
const updatesPerBlock = 100;
const total = blocks * updatesPerBlock;

// Live feed: the producer sends independent events. Replay: the application
// acknowledges each update and the feed immediately delivers the next one.
export function traceDashboard(replay: boolean, useQueue: boolean) {
  const counts = Array<number>(blocks).fill(0);
  let handled = 0;
  let depth = 0;
  let peak = 0;
  let overflow = false;

  function deliver() {
    depth++;
    peak = Math.max(peak, depth);
    next({ id: "update", payload: handled % blocks });
    depth--;
  }

  const unused = { subscribe() {} };
  const store = { ...unused, handle(block: number) {
    counts[block]++;
    handled++;
  } };
  const http = { ...unused, handle() {
    if (handled < total) deliver();
  } };
  const modules = { dom: unused, http, store, timer: unused, router: unused };
  function app({ payload }: { payload: number }) {
    const update = { type: "store", payload };
    return replay ? [update, { type: "http", payload: "ack" }] : [update];
  }
  const next = useQueue ? queued(app, modules) : direct(app, modules);
  try {
    if (replay) deliver();
    else for (let i = 0; i < total; i++) deliver();
  } catch (error) {
    if (!(error instanceof RangeError) || useQueue || !replay) throw error;
    overflow = true;
  }
  return { handled, peak, overflow, counts };
}

export function compare(replay: boolean) {
  return [traceDashboard(replay, false), traceDashboard(replay, true)];
}

export const queueStart = { replay: false, runs: compare(false) };

export function queueView(ru: boolean) {
  return ({ replay, runs }: typeof queueStart) => {
    const lanes = runs.map(({ handled, peak, overflow, counts }, index) => ({
      title: index ? (ru ? "С очередью" : "With a queue") : (ru ? "Прямой вызов next" : "Direct call to next"),
      handled, peak, overflow,
      blocks: counts.map((count, id) => ({ id, complete: count === updatesPerBlock })),
      result: overflow ? (ru ? "Стек переполнен" : "Stack overflow") : (ru ? "Все блоки обновлены" : "All blocks updated"),
    }));
    const liveNote = ru
      ? "Оба движка обработали все события. Каждый вызов next успел завершиться до следующего."
      : "Both engines processed every event. Each call to next returned before the next one began.";
    const replayNote = ru
      ? "Слева каждое подтверждение углубляет цепочку вызовов. Справа next ставит событие в очередь и сразу возвращается."
      : "On the left, each acknowledgement nests another call. On the right, next queues the event and returns immediately.";
    return { lanes, note: replay ? replayNote : liveNote, live: String(!replay), replay: String(replay) };
  };
}
