import { snapshotView } from "./snapshot-view.ts";
import view from "../static-rust/src/snapshot.pavlus";
import type { Model } from "./snapshot-data.ts";

const decoder = new TextDecoder();
let previous: Model | undefined;
let wasm: ReturnType<typeof snapshotView> | undefined;
self.onmessage = ({
  data,
}: MessageEvent<{ module?: WebAssembly.Module; bytes: Uint8Array }>) => {
  if (data.module) wasm = snapshotView(data.module);
  const start = performance.now();
  if (wasm) {
    const patches = wasm(data.bytes);
    self.postMessage({ patches, compute: performance.now() - start });
  } else {
    const next: Model = JSON.parse(decoder.decode(data.bytes));
    const patches = previous ? view.diff(previous, next) : [];
    previous = next;
    self.postMessage({ patches, compute: performance.now() - start });
  }
};
