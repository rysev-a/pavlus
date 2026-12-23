import type { Effect, Plugin, Dispatch } from "@pavlus/client";
import demoCss from "../player/demo.css?inline";
import { compile } from "./compiler.ts";
import { example, type Editor } from "./editor.ts";
import { readFlow, type Flow } from "./graph.ts";
import { zoom } from "./layout.ts";
import { source } from "./present.ts";

const key = "pavlus.studio.v1";

export function restore() {
  try {
    return readFlow(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return example();
  }
}

async function download(flow: Flow, format: string) {
  let content: string;
  if (format === "html") {
    const code = compile(flow, false).replace(/^export /gm, "");
    const { default: player } = await import("virtual:player");
    content =
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pavlus app</title>' +
      "<style>body{background:#f4f6fb;display:grid;min-height:100dvh;margin:0;place-items:center}main{width:min(390px,94vw)}" +
      demoCss +
      "</style>" +
      "<main></main><script>" +
      player.replace(/<\/script/gi, "<\\/script") +
      ";\n(()=>{" +
      code +
      "\nPavlusDemo.mount({initial,screens,scenario})})();</script>";
  } else
    content = format === "ts" ? compile(flow) : JSON.stringify(flow, null, 2);
  const a = document.createElement("a");
  a.download =
    (flow.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "app") +
    (format === "json" ? ".scenario.json" : "." + format);
  a.href = URL.createObjectURL(
    new Blob([content], {
      type: format === "html" ? "text/html" : "text/plain",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function controls(
  dispatch: Dispatch,
  getState: () => Editor,
  signal: AbortSignal,
) {
  const board = document.querySelector<HTMLElement>("#board")!;
  const send = (id: string, payload?: unknown) => dispatch({ id, payload });
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width && height) send("resize", { width, height });
  });
  observer.observe(board);
  signal.addEventListener("abort", () => observer.disconnect());
  let cancelGesture: (() => void) | undefined;
  board.addEventListener(
    "focusin",
    (e) => {
      if (e.target instanceof HTMLInputElement)
        e.target.dataset.original = e.target.value;
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.target instanceof HTMLInputElement && e.target.closest(".local")) {
        if (e.key === "Escape")
          e.target.value = e.target.dataset.original ?? "";
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          e.target.blur();
          if (e.target.classList.contains("actionName")) return;
          if (getState().menu) send("dismiss");
        }
        return;
      }
      if (e.key === "Escape")
        return cancelGesture ? cancelGesture() : send("dismiss");
      if (cancelGesture) return;
      if ((e.target as Element).closest("input,select,textarea")) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "a" &&
        !getState().source
      ) {
        e.preventDefault();
        return send("selectAll");
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        send(e.shiftKey ? "redo" : "undo");
      }
      if (e.key === "Delete" && !getState().source) send("delete");
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if ((e.target as Element).closest(".local")) return;
      // Commit the active field before a different selection unmounts it.
      if (
        document.activeElement instanceof HTMLInputElement &&
        document.activeElement.closest(".local")
      )
        document.activeElement.blur();
      if (getState().menu && !(e.target as Element).closest(".anchor,.status"))
        send("dismiss");
    },
    { signal },
  );
  board.addEventListener(
    "wheel",
    (e) => {
      if ((e.target as Element).closest(".source,.menu,.pop")) return;
      e.preventDefault();
      if (cancelGesture) return;
      const rect = board.getBoundingClientRect();
      send(
        "camera",
        zoom(
          getState().camera,
          { x: e.clientX - rect.x, y: e.clientY - rect.y },
          Math.exp(-e.deltaY * 0.0018),
        ),
      );
    },
    { passive: false, signal },
  );

  // The temporary line is pointer feedback. A completed drag sends a single
  // command through the same transition as the destination picker.
  let swallowed = false;
  window.addEventListener(
    "click",
    (e) => {
      if (swallowed && e.detail) {
        e.stopImmediatePropagation();
        swallowed = false;
        return;
      }
      const target = e.target as Element;
      const id = target.closest<HTMLElement>("[data-node]")?.dataset.node;
      const { link, hand, selection } = getState();
      if (!id || link) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        e.stopImmediatePropagation();
        return send("toggle", id);
      }
      const field = target.closest<HTMLElement>("[data-edit]")?.dataset.edit;
      const selected = selection.length === 1 && selection[0] === id;
      if (!hand && field && (selected || field !== "name")) {
        e.stopImmediatePropagation();
        if (!selected) send("select", id);
        send("menu", field);
      }
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      swallowed = false;
      const origin = (e.target as Element).closest<HTMLElement>("[data-wire]");
      if (!origin || !e.isPrimary || e.button !== 0) return;
      const { from, wire: action } = origin.dataset;
      const path = document.querySelector<SVGPathElement>("#drawing path")!;
      const drag = new AbortController();
      const opts = { signal: AbortSignal.any([signal, drag.signal]) };
      let hovered: HTMLElement | null = null;
      const clear = () => {
        board.classList.remove("wiring");
        hovered?.classList.remove("receiving");
        path.removeAttribute("d");
        drag.abort();
      };
      document.addEventListener(
        "pointermove",
        (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          const x = ev.clientX,
            y = ev.clientY;
          if (!swallowed && Math.hypot(x - e.clientX, y - e.clientY) < 4)
            return;
          swallowed = true;
          board.classList.add("wiring");
          const mid = (x + e.clientX) / 2;
          path.setAttribute(
            "d",
            "M" +
              e.clientX +
              "," +
              e.clientY +
              " C" +
              mid +
              "," +
              e.clientY +
              " " +
              mid +
              "," +
              y +
              " " +
              x +
              "," +
              y,
          );
          hovered?.classList.remove("receiving");
          hovered =
            document
              .elementFromPoint(x, y)
              ?.closest<HTMLElement>("[data-node]:not(.start)") ?? null;
          hovered?.classList.add("receiving");
        },
        opts,
      );
      document.addEventListener(
        "pointerup",
        (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          const to = hovered?.dataset.node;
          clear();
          if (to) send("drop", { from, action, to });
        },
        opts,
      );
      document.addEventListener("pointercancel", clear, opts);
      document.addEventListener(
        "keydown",
        (ev) => {
          if (ev.key === "Escape") clear();
        },
        opts,
      );
    },
    { signal, capture: true },
  );
  board.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as Element;
      if (
        !e.isPrimary ||
        (e.button !== 0 && e.button !== 1) ||
        cancelGesture ||
        target.closest(".float,.caption,.tip,.source")
      )
        return;
      const state = getState();
      if (state.link) return;
      const { camera, selection } = state;
      const pan = state.hand || e.button === 1;
      if (e.button === 1) e.preventDefault();
      const id = target.closest<HTMLElement>("[data-node]")?.dataset.node;
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      const ids =
        id && !selection.includes(id)
          ? [...(additive ? selection : []), id]
          : selection;
      // Measure once in viewport coordinates, including the current pan and zoom.
      const boardRect = board.getBoundingClientRect();
      const candidates =
        pan || id
          ? []
          : Array.from(
              board.querySelectorAll<HTMLElement>("[data-node]"),
              (el) => ({
                id: el.dataset.node!,
                rect: el.getBoundingClientRect(),
              }),
            );
      const move = (ev: PointerEvent, end = false) => {
        if (ev.pointerId !== e.pointerId) return;
        const dx = ev.clientX - e.clientX,
          dy = ev.clientY - e.clientY;
        if (!swallowed && Math.hypot(dx, dy) < 4) {
          if (end && !id && !pan && !additive) send("selectGroup", []);
          return;
        }
        swallowed = true;
        if (pan) {
          send("camera", { ...camera, x: camera.x + dx, y: camera.y + dy });
        } else if (id) {
          send(end ? "move" : "drag", {
            ids,
            dx: Math.round(dx / camera.scale),
            dy: Math.round(dy / camera.scale),
          });
        } else {
          const left = Math.min(e.clientX, ev.clientX),
            top = Math.min(e.clientY, ev.clientY);
          const width = Math.abs(dx),
            height = Math.abs(dy);
          const hits = new Set(additive ? selection : []);
          for (const candidate of candidates) {
            const r = candidate.rect;
            if (
              r.right >= left &&
              r.left <= left + width &&
              r.bottom >= top &&
              r.top <= top + height
            )
              hits.add(candidate.id);
          }
          if (end) send("selectGroup", [...hits]);
          else
            send("marquee", {
              ids: [...hits],
              x: left - boardRect.x,
              y: top - boardRect.y,
              width,
              height,
            });
        }
      };
      const drag = new AbortController();
      const opts = { signal: AbortSignal.any([signal, drag.signal]) };
      const finish = () => {
        drag.abort();
        cancelGesture = undefined;
      };
      cancelGesture = () => {
        swallowed = true;
        finish();
        send("cancelGesture");
      };
      window.addEventListener("pointermove", (ev) => move(ev), opts);
      window.addEventListener(
        "pointerup",
        (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          move(ev, true);
          finish();
        },
        opts,
      );
      window.addEventListener("pointercancel", cancelGesture, opts);
      window.addEventListener("blur", cancelGesture, opts);
    },
    { signal },
  );
}

export function browser(getState: () => Editor): Plugin<Effect> {
  const controller = new AbortController();
  let timer = 0;
  return {
    init(dispatch) {
      queueMicrotask(() => {
        if (!controller.signal.aborted)
          controls(dispatch, getState, controller.signal);
      });
    },
    handle({ type, data }, dispatch) {
      const send = (id: string, payload?: unknown) => dispatch({ id, payload });
      const report = (e: unknown) =>
        send("notify", e instanceof Error ? e.message : String(e));
      const state = getState();
      switch (type) {
        case "persist":
          try {
            localStorage.setItem(key, JSON.stringify(data));
          } catch {
            send(
              "notify",
              "Storage unavailable. Export your scenario to keep it.",
            );
          }
          break;
        case "export":
          void download(state.flow, String(data)).catch(report);
          break;
        case "clearNotice":
          clearTimeout(timer);
          timer = window.setTimeout(() => send("clearNotice"), 3600);
          break;
        case "copy":
          void navigator.clipboard
            .writeText(source(state))
            .then(() => send("notify", "Copied to clipboard"), report);
          break;
        case "new":
        case "reset":
          send(type + "Confirmed");
          break;
        case "rename":
          send("renamed", prompt("Scenario name", state.flow.name));
          break;
        case "focusField":
        case "focusAction":
          queueMicrotask(() =>
            document
              .querySelector<HTMLInputElement>(
                type === "focusField"
                  ? ".inline-field input"
                  : ".action:last-child .actionName",
              )
              ?.select(),
          );
          break;
        case "open": {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".json";
          input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
              if (file.size > 2e6)
                throw Error("Choose a scenario smaller than 2 MB.");
              send("imported", readFlow(JSON.parse(await file.text())));
            } catch (e) {
              report(e);
            }
          };
          input.click();
        }
      }
    },
    dispose() {
      controller.abort();
      clearTimeout(timer);
    },
  };
}
