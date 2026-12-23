import { expect, test, vi } from "vitest";
import { startBoard } from "./automatic-scope.ts";
import { startup } from "./startup.ts";
import { tryReplies, type Action } from "./lifetimes.ts";

test("the startup diagram shows pending replies before ready and cleanup on failure", () => {
  expect(startup(false)).toEqual({
    calls: [
      "source.init()",
      "log.init()",
      'log.write("online")',
      'log.write("ready")',
    ],
  });
  expect(startup(true)).toEqual({
    calls: ["source.init()", "log.init()", "log.dispose()", "source.dispose()"],
    error: "Log unavailable",
  });
});

const scenarios: [Action, boolean[]][] = [
  ["keep", [true, true]],
  ["close", [false, true]],
  ["reopen", [false, true, true]],
  ["remove", [false, false]],
  ["replace", [false, false, true]],
];

test.each(scenarios)(
  "the reply experiment records real signals and deliveries for %s",
  (action, expected) => {
    const rows = tryReplies(action);
    expect(rows.map((row) => row.delivered)).toEqual(expected);
    expect(rows.map((row) => row.aborted)).toEqual(expected.map((ok) => !ok));
    expect(rows.map((row) => row.scope)).toEqual(
      ["cards.7", "cards.8", "cards.7"].slice(0, expected.length),
    );
  },
);

test("removing one state key actually clears that card’s timer", () => {
  vi.useFakeTimers();
  const finished = vi.fn();
  const app = startBoard(finished);
  try {
    app.dispatch({ id: "card.7.save" });
    app.dispatch({ id: "card.8.save" });
    expect(vi.getTimerCount()).toBe(2);
    app.dispatch({ id: "close7" });
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(finished.mock.calls).toEqual([["card.8"]]);
  } finally {
    app.dispose();
    vi.useRealTimers();
  }
});
