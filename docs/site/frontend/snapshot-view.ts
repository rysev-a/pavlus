// The same ABI as framework/rust/live/browser/dom.js. Each instance retains
// its own previous tree. Only the next UTF-8 snapshot crosses the boundary.
export function snapshotView(module: WebAssembly.Module) {
  const wasm = new WebAssembly.Instance(module).exports as {
    memory: WebAssembly.Memory;
    reserve(size: number): number;
    render(): number;
    diff(): number;
    result(): number;
  };
  const decoder = new TextDecoder();
  let seeded = false;
  return (bytes: Uint8Array) => {
    const ptr = wasm.reserve(bytes.byteLength);
    new Uint8Array(wasm.memory.buffer, ptr, bytes.byteLength).set(bytes);
    if (!seeded) {
      wasm.render();
      seeded = true;
      return [];
    }
    const length = wasm.diff();
    const result = new Uint8Array(wasm.memory.buffer, wasm.result(), length);
    return JSON.parse(decoder.decode(result)) as unknown[][];
  };
}
