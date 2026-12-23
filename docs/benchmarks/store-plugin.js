import createApp from "../../framework/rust/live/browser/core.js";
import wasmPlugin from "../../framework/rust/live/browser/wasm-plugin.js";
import { patch } from "../../framework/rust/live/browser/dom.js";

const encoder = new TextEncoder(),
  decoder = new TextDecoder();
function write(wasm, text) {
  const bytes = encoder.encode(text);
  const ptr = wasm.reserve(bytes.length);
  new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
}
function read(wasm, size) {
  return decoder.decode(
    new Uint8Array(wasm.memory.buffer, wasm.result(), size),
  );
}

export function mount(root, module, retained, model) {
  const app = createApp((command) => [{ plugin: "rows", ...command }]);
  const remove = app.use(
    wasmPlugin("rows", module, ({ root }) => {
      let memory;
      return {
        imports: {
          dom: {
            insert_row(before, ptr, len) {
              const html = decoder.decode(
                new Uint8Array(memory.buffer, ptr, len),
              );
              patch(root, [
                "list",
                [0],
                [],
                [[html, before === -1 ? null : before]],
              ]);
            },
            remove_row(index) {
              patch(root, ["list", [0], [index], []]);
            },
            move_row(from, before) {
              patch(root, [
                "list",
                [0],
                [],
                [[from, before === -1 ? null : before]],
              ]);
            },
            set_name(index, ptr, len) {
              patch(root, [
                "text",
                [0, index],
                decoder.decode(new Uint8Array(memory.buffer, ptr, len)),
              ]);
            },
          },
        },
        init(wasm) {
          memory = wasm.memory;
          write(wasm, JSON.stringify(model));
          root.innerHTML = read(wasm, retained ? wasm.seed() : wasm.render());
          if (retained) model = null;
        },
        handle(
          wasm,
          { type, rows, index, from, to, edit, name, insert, remove, key },
        ) {
          if (type === "snapshot") {
            write(wasm, JSON.stringify({ rows }));
            for (const change of JSON.parse(read(wasm, wasm.diff())))
              patch(root, change);
            return;
          }
          if (type === "insert") {
            write(wasm, JSON.stringify({ rows }));
            root.firstElementChild.innerHTML = read(wasm, wasm.replace_rows());
            return;
          }
          if (type === "clear") {
            wasm.clear_rows();
            root.firstElementChild.replaceChildren();
            return;
          }
          if (type === "edit") {
            write(wasm, name);
            return wasm.edit_row(index);
          }
          if (type === "move") return wasm.move_item(from, to);
          if (retained) {
            if (remove !== undefined) return wasm.remove(remove);
            write(wasm, name);
            if (insert !== undefined) return wasm.insert(insert, key);
            wasm.update_rows(from, to, edit);
          } else {
            const { rows } = model;
            const [row] = rows.splice(from, 1);
            rows.splice(to, 0, row);
            rows[edit].name = name;
            write(wasm, JSON.stringify(model));
            for (const change of JSON.parse(read(wasm, wasm.diff())))
              patch(root, change);
          }
        },
      };
    }),
    { root },
  );
  return { dispatch: app.dispatch, remove };
}
