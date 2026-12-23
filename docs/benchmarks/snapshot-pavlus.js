import dom, { patch } from "../../framework/rust/live/browser/dom.js";
import view from "../site/static-rust/src/snapshot.pavlus";
import { DomPlugin } from "@pavlus/client/plugins/dom";

export async function mount(root, mode) {
  const wasm = mode.startsWith("wasm");
  const worker = mode.endsWith("Worker") ? new Worker("/snapshot.js") : null;
  const module = wasm
    ? await WebAssembly.compile(
        await (await fetch("/snapshot.wasm")).arrayBuffer(),
      )
    : undefined;
  const encoder = new TextEncoder();
  const host = wasm ? dom() : new DomPlugin();
  if (wasm) host.init({ root });
  let previous;
  return async (rows) => {
    const next = { rows };
    if (!previous) {
      if (wasm)
        host.handle({ type: "render", previous: next, next, view: module });
      else host.mount(root, view, { ctx: { getState: () => next } });
    }
    if (worker) {
      const bytes = encoder.encode(JSON.stringify(next));
      const edits = await new Promise((resolve, reject) => {
        worker.onerror = worker.onmessageerror = reject;
        worker.onmessage = ({ data }) => resolve(data.patches);
        worker.postMessage({ module: previous ? undefined : module, bytes }, [
          bytes.buffer,
        ]);
      });
      if (wasm) for (const edit of edits) patch(root, edit);
      else host.update(root, edits);
    } else if (previous) {
      if (wasm) host.handle({ type: "render", previous, next, view: module });
      else host.update(root, view.diff(previous, next));
    }
    previous = next;
  };
}
