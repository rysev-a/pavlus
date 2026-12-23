import { expect, test } from "vitest";
import { compare } from "./queue-lab.ts";

test("independent events do not accumulate on the call stack", () => {
  for (const run of compare(false)) {
    expect(run).toMatchObject({ handled: 10000, peak: 1, overflow: false });
    expect(run.counts).toEqual(Array(100).fill(100));
  }
});

test("immediate delivery on acknowledgement nests calls only without the queue", () => {
  const [direct, queued] = compare(true);
  expect(direct.peak).toBeGreaterThan(1);
  expect(direct.overflow || direct.handled === 10000).toBe(true);
  expect(queued).toMatchObject({ handled: 10000, peak: 2, overflow: false });
  expect(queued.counts).toEqual(Array(100).fill(100));
});
