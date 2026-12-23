// Each registration owns its instance. The binding chooses the command ABI
// and browser imports. The core only sees a normal Pavlus plugin.
export default function wasmPlugin(name, module, bind) {
  let binding, wasm;
  return {
    name,
    init(ctx) {
      binding = bind(ctx);
      wasm = new WebAssembly.Instance(module, binding.imports).exports;
      binding.init?.(wasm);
    },
    handle(effect, context) {
      binding.handle(wasm, effect, context);
    },
    dispose() {
      try {
        if (wasm) binding.dispose?.(wasm);
      } finally {
        binding = wasm = undefined;
      }
    },
  };
}
