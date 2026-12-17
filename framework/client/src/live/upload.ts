import type { Plugin } from "@pavlus/core";
export default function upload(): Plugin {
  const ctrl = new AbortController();
  return {
    name: "upload",
    init() {
      document.addEventListener(
        "change",
        async (e) => {
          const input = e.target;
          if (
            !(input instanceof HTMLInputElement) ||
            !input.matches("input[data-upload]")
          )
            return;
          const file = input.files?.[0],
            form = input.form;
          if (!file || !form) return;
          const status = form.querySelector("output")!;
          const ref =
            form.querySelector<HTMLInputElement>("input[type=hidden]")!;
          input.disabled = true;
          try {
            if (file.size > Number(input.dataset.limit)) throw Error();
            status.textContent = "Uploading…";
            const path = new URL(input.dataset.upload!, location.href);
            if (path.origin !== location.origin) throw Error();
            const res = await fetch(path, {
              method: "POST",
              body: file,
              signal: ctrl.signal,
            });
            if (!res.ok) throw Error();
            ref.value = (await res.json()).ref;
            status.textContent = "";
            if (form.isConnected) form.requestSubmit();
          } catch {
            status.textContent =
              "Could not upload. Check the file type and size.";
          } finally {
            input.disabled = false;
            input.value = "";
          }
        },
        { signal: ctrl.signal },
      );
    },
    handle() {},
    dispose() {
      ctrl.abort();
    },
  };
}
