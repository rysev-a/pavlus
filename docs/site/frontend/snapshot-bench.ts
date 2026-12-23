import type { Patch } from "@pavlus/client";
import view from "../static-rust/src/snapshot.pavlus";
import { snapshotView } from "./snapshot-view.ts";
import { snapshot, type Scenario } from "./snapshot-data.ts";

type Sample = { total: number; compute: number; main: number };
type Edits = unknown[][];
type Reply = { patches: Edits | Patch[]; compute: number };
export const paths = ["ts", "tsWorker", "wasm", "wasmWorker"] as const;
type Path = (typeof paths)[number];
export type Results = {
  size: number;
  times: Record<Path, Sample>;
  patches: Edits;
  bytes: number;
};
export type Config = { size: number; scenario: Scenario };

function median(samples: Sample[]): Sample {
  function middle(key: keyof Sample) {
    const times = samples.map((s) => s[key]).sort((a, b) => a - b);
    const mid = times.length / 2;
    return (times[mid - 1] + times[mid]) / 2;
  }
  return {
    total: middle("total"),
    compute: middle("compute"),
    main: middle("main"),
  };
}

// These templates have one text child per li. Wasm addresses the li itself,
// and uses null as the list's end anchor. Compare after timing each path.
function normalize(patches: Patch[], size: number): Edits {
  return patches.map((p) => {
    if (p.op === "text" && p.at?.length === 3 && p.at[2] === 0)
      return ["text", p.at.slice(0, 2), p.text];
    if (p.op === "move" && p.rows?.width === 1 && p.rows.source !== undefined)
      return [
        "list",
        p.at,
        [],
        [[p.rows.source, p.rows.before === size ? null : p.rows.before]],
      ];
    throw Error("Unexpected list patch");
  });
}

function request(
  worker: Worker,
  bytes: Uint8Array,
  signal: AbortSignal,
  module?: WebAssembly.Module,
) {
  return new Promise<Reply>((resolve, reject) => {
    const abort = () => reject(Error("Benchmark stopped"));
    signal.addEventListener("abort", abort, { once: true });
    const finish = () => signal.removeEventListener("abort", abort);
    worker.onerror = worker.onmessageerror = () => {
      finish();
      reject(Error("Worker unavailable"));
    };
    worker.onmessage = ({ data }) => {
      finish();
      resolve(data);
    };
    worker.postMessage({ bytes, module }, [bytes.buffer]);
  });
}

export async function benchmark(
  { size, scenario }: Config,
  wasmURL: string,
  workerURL: string,
  signal: AbortSignal,
): Promise<Results> {
  const response = await fetch(wasmURL, { signal });
  if (!response.ok) throw Error("Snapshot module unavailable");
  const module = await WebAssembly.compile(await response.arrayBuffer());
  const diff = snapshotView(module);
  const encoder = new TextEncoder();
  const encode = (model: unknown) => encoder.encode(JSON.stringify(model));
  signal.throwIfAborted();
  const samples: Record<Path, Sample[]> = {
    ts: [],
    tsWorker: [],
    wasm: [],
    wasmWorker: [],
  };
  const tsWorker = new Worker(workerURL);
  let wasmWorker: Worker | undefined;
  try {
    wasmWorker = new Worker(workerURL);
    let previous = snapshot(size, scenario, false);
    const seed = encode(previous);
    // Each worker keeps its own previous snapshot. Seed and warm up outside timing.
    const ready = Promise.all([
      request(tsWorker, seed.slice(), signal),
      request(wasmWorker, seed.slice(), signal, module),
    ]);
    diff(seed);
    await ready;
    let patches: Edits = [],
      bytes = 0;
    for (let i = 0; i < 8; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      const model = snapshot(size, scenario, i % 2 === 0);
      let expected: string | undefined;
      // Rotate the starting path. Never overlap a worker with a timed local diff.
      for (let j = 0; j < paths.length; j++) {
        signal.throwIfAborted();
        const key = paths[(i + j) % paths.length];
        let edits: Edits | Patch[], main: number, compute: number;
        const start = performance.now();
        if (key === "ts") {
          edits = view.diff(previous, model);
          main = compute = performance.now() - start;
        } else if (key === "wasm") {
          const input = encode(model);
          const entered = performance.now();
          edits = diff(input);
          const end = performance.now();
          compute = end - entered;
          main = end - start;
          if (i === 2) bytes = input.byteLength;
        } else {
          const pending = request(
            key === "tsWorker" ? tsWorker : wasmWorker,
            encode(model),
            signal,
          );
          main = performance.now() - start;
          const reply = await pending;
          compute = reply.compute;
          edits = reply.patches;
        }
        const total =
          key === "ts" || key === "wasm" ? main : performance.now() - start;
        if (i >= 2) samples[key].push({ main, compute, total });
        const normalized = key.startsWith("ts")
          ? normalize(edits as Patch[], size)
          : (edits as Edits);
        const result = JSON.stringify(normalized);
        expected ??= result;
        if (result !== expected) throw Error("Patch mismatch for " + key);
        if (i === 2) patches = normalized;
      }
      previous = model;
    }
    const times = Object.fromEntries(
      paths.map((key) => [key, median(samples[key])]),
    ) as Results["times"];
    return { size, times, patches, bytes };
  } finally {
    tsWorker.terminate();
    wasmWorker?.terminate();
  }
}
