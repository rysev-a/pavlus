// Run from the workspace with Node 24. Timing and allocation sampling are separate.
import { Session } from "node:inspector/promises";
import { compileToView } from "@pavlus/client/compiler";

const view = compileToView(`ul
  for row in rows key row.id
    li {row.name}`);

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

async function sampleBytes(run) {
  const session = new Session();
  session.connect();
  try {
    await session.post("HeapProfiler.startSampling", {
      samplingInterval: 4096,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    run();
    const { profile } = await session.post("HeapProfiler.stopSampling");
    return profile.samples.reduce((sum, item) => sum + item.size, 0);
  } finally {
    session.disconnect();
  }
}

console.log("Rows  Change  Patches  µs/diff  Sampled JS KiB/diff");
for (const size of [1000, 10000]) {
  const rows = Array.from({ length: size }, (_, id) => ({
    id,
    name: `User ${id}`,
  }));
  const prev = { rows };
  const runs = 200000 / size;
  for (const [label, next] of [
    ["edit", { rows: rows.with(1, { id: 1, name: "Edited" }) }],
    [
      "insert",
      { rows: rows.toSpliced(size / 2, 0, { id: size, name: "New" }) },
    ],
    ["reorder", { rows: [rows.at(-1), ...rows.slice(0, -1)] }],
  ]) {
    const run = () => {
      for (let i = 0; i < runs; i++) view.diff(prev, next);
    };
    run();
    run();
    const micros = median(
      Array.from({ length: 9 }, () => {
        const start = performance.now();
        run();
        return ((performance.now() - start) * 1000) / runs;
      }),
    );
    const bytes = await sampleBytes(run);
    console.log(
      size,
      label,
      view.diff(prev, next).length,
      micros.toFixed(1),
      (bytes / 1024 / runs).toFixed(1),
    );
  }
}
