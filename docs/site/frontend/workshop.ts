import { type Effect, type Plugin, viewOf } from "@pavlus/client";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { mountComponent } from "../shared/mount.ts";
import { handle, initial, select, type State } from "./workshop-app.ts";
import template from "./workshop.pavlus";

// The browser owns focus, scroll positions and the cross-origin preview.
// Requests, timers, state writes and template patches use Pavlus plugins.
function workbench(root: Element): Plugin<Effect, State> {
  const events = new AbortController();
  const { signal } = events;
  return {
    name: "workbench",
    handle(effect, ctx) {
      if (effect.type === "measure") return;
      const editor = root.querySelector<HTMLTextAreaElement>("#editor")!;
      const syntax = root.querySelector<HTMLElement>("#syntax")!;
      const sync = () => {
        syntax.scrollTop = editor.scrollTop;
        syntax.scrollLeft = editor.scrollLeft;
      };
      if (effect.type === "mounted") {
        const visibility = () =>
          ctx.dispatch({ id: "visibility", payload: !document.hidden });
        document.addEventListener("visibilitychange", visibility, { signal });
        if (document.hidden) visibility();
        editor.addEventListener("scroll", sync, { signal });
        editor.addEventListener(
          "keydown",
          (ev) => {
            if (ev.key !== "s" || !(ev.metaKey || ev.ctrlKey)) return;
            ev.preventDefault();
            ctx.dispatch({ id: "save" });
          },
          { signal },
        );
        window.addEventListener(
          "message",
          (ev) => {
            const preview = root.querySelector<HTMLIFrameElement>("#preview");
            if (
              !preview ||
              ev.source !== preview.contentWindow ||
              ev.origin !== new URL(preview.src).origin
            )
              return;
            const request = ev.data?.request;
            if (typeof request !== "string" || !/^[\w-]{12}$/.test(request))
              return;
            ctx.dispatch({
              id: "previewed",
              payload: {
                request,
                editing: document.activeElement === editor,
                reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
              },
            });
          },
          { signal },
        );
        ctx.dispatch({
          id: "environment",
          payload: location.origin === "http://localhost:5198",
        });
      }
      if (effect.type === "painted") {
        const prev = effect.prev as State;
        const next = ctx.getState();
        if (prev.current !== next.current || prev.target !== next.target) {
          const active = syntax.querySelector<HTMLElement>(".hot");
          editor.scrollTop = active ? Math.max(0, active.offsetTop - 65) : 0;
          editor.scrollLeft = 0;
          sync();
        }
        if (prev.history !== next.history) {
          const terminal = root.querySelector<HTMLElement>("#terminal")!;
          terminal.scrollTop = terminal.scrollHeight;
        }
      }
    },
    dispose() {
      events.abort();
    },
  };
}

const root = document.getElementById("workshop-demo")!;
const starters = JSON.parse(document.getElementById("starter")!.textContent!);
mountComponent(
  root,
  initial(starters),
  viewOf(template, { select })!,
  handle,
  workbench(root),
  createHttpPlugin(),
);
