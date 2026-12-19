import type { Plugin, PluginContext } from "@pavlus/client";
import type { State } from "./model.ts";

export function createCamera(): Plugin {
  let ctx: PluginContext<State>,
    canvas: HTMLElement,
    layer: HTMLElement,
    workspace: HTMLElement;
  let tx = 0,
    ty = 0,
    k = 1,
    auto = true,
    inset = 0,
    animation = 0;
  let observer: ResizeObserver;
  let drag: { x: number; y: number; side?: string; w: number } | null = null;
  function paint() {
    layer.style.transform = `translate(${tx}px,${ty}px) scale(${k})`;
    layer.style.setProperty("--diagram-scale", String(k));
    canvas.style.backgroundPosition = `${tx}px ${ty}px`;
    const percent = Math.round(k * 100);
    if (ctx.getState().zoom !== percent)
      ctx.dispatch({ id: "zoomed", payload: percent });
  }
  function fit(focus = false) {
    auto = true;
    const node = layer.querySelector("svg");
    if (!node || !canvas.clientWidth) return;
    const w = Number(node.getAttribute("width")),
      h = Number(node.getAttribute("height"));
    k = Math.max(
      ctx.getState().tab === "causality" ? 0 : 0.22,
      Math.min(
        1.25,
        Math.max(1, canvas.clientWidth - 24) / w,
        Math.max(1, canvas.clientHeight - inset - 12) / h,
      ),
    );
    tx = (canvas.clientWidth - w * k) / 2;
    ty = inset + (canvas.clientHeight - inset - h * k) / 2;
    // Keep a long history legible. Fit still shows the whole recording.
    const active =
      focus && layer.querySelector<SVGRectElement>(".cause-node.current rect");
    const chain = ctx.getState().perspective === "why";
    if (active && k < (chain ? 0.62 : 0.82)) {
      const fullstack = active.parentElement?.hasAttribute("data-runtime");
      k = fullstack ? 0.84 : 1;
      const b = active.getBBox();
      tx = Math.min(
        12,
        Math.max(
          canvas.clientWidth - w * k - 12,
          canvas.clientWidth * (fullstack ? 0.7 : 0.5) -
            (b.x + b.width / 2) * k,
        ),
      );
      if (h * k > canvas.clientHeight - inset - 12)
        ty = Math.min(
          inset + 6,
          Math.max(
            canvas.clientHeight - h * k - 6,
            (canvas.clientHeight + inset) / 2 - (b.y + b.height / 2) * k,
          ),
        );
      else ty = inset + (canvas.clientHeight - inset - h * k) / 2;
    }
    paint();
  }
  function zoom(
    factor: number,
    x = canvas.clientWidth / 2,
    y = canvas.clientHeight / 2,
  ) {
    auto = false;
    const scale = Math.min(3.5, Math.max(Math.min(k, 0.09), k * factor));
    tx = x - ((x - tx) * scale) / k;
    ty = y - ((y - ty) * scale) / k;
    k = scale;
    paint();
  }
  function move(ms: number) {
    cancelAnimationFrame(animation);
    if (auto) fit();
    const dot = layer.querySelector<SVGGElement>("#packet");
    const path = layer.querySelector<SVGPathElement>("#motionPath");
    if (!dot) return;
    dot.style.opacity = "0";
    if (!ms || !path || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const start = performance.now(),
      length = path.getTotalLength();
    const frame = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const v = path.getPointAtLength(length * (p * p * (3 - 2 * p)));
      dot.setAttribute("transform", `translate(${v.x} ${v.y})`);
      dot.style.opacity = String(Math.min(1, 6 * p, 6 * (1 - p)));
      if (p < 1) animation = requestAnimationFrame(frame);
    };
    animation = requestAnimationFrame(frame);
  }
  function listen() {
    const signal = ctx.signal;
    canvas = document.querySelector("#canvas")!;
    workspace = document.querySelector(".workspace")!;
    layer = document.querySelector("#diagram")!;
    observer = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      // In a short panel the tools move into the header, leaving the full
      // canvas for the drawing. A narrow or tall canvas keeps the tree vertical.
      inset = Number(getComputedStyle(canvas).getPropertyValue("--inset"));
      const horizontal = inset === 0 && w > h * 1.4;
      if (horizontal !== ctx.getState().horizontal)
        ctx.dispatch({ id: "orientation", payload: horizontal });
      if (auto) fit(ctx.getState().tab === "causality");
    });
    observer.observe(canvas);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const b = canvas.getBoundingClientRect();
        zoom(
          Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * 0.0025),
          e.clientX - b.left,
          e.clientY - b.top,
        );
      },
      { passive: false, signal },
    );
    workspace.addEventListener(
      "pointerdown",
      (e) => {
        const node = e.target as Element;
        const side = node.closest<HTMLElement>("[data-resize]")?.dataset.resize;
        if (
          e.button !== 0 ||
          (!side &&
            (!canvas.contains(node) || node.closest("button,[role=button]")))
        )
          return;
        const w = workspace
          .querySelector(side === "left" ? ".sidebar" : ".inspector")!
          .getBoundingClientRect().width;
        drag = { x: e.clientX, y: e.clientY, side, w };
        workspace.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    workspace.addEventListener(
      "pointermove",
      (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        if (drag.side) {
          const width = Math.min(
            innerWidth * 0.42,
            Math.max(165, drag.w + dx * (drag.side === "left" ? 1 : -1)),
          );
          workspace.style.setProperty("--resize-" + drag.side, width + "px");
        } else {
          auto = false;
          tx += dx;
          ty += dy;
          drag.x = e.clientX;
          drag.y = e.clientY;
          paint();
        }
      },
      { signal },
    );
    workspace.addEventListener("lostpointercapture", () => (drag = null), {
      signal,
    });
    document.addEventListener(
      "fullscreenchange",
      () => {
        if (!document.fullscreenElement) ctx.dispatch({ id: "exitFull" });
      },
      { signal },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        const s = ctx.getState(),
          target = e.target as Element;
        if (e.key === "Escape") {
          ctx.dispatch({ id: "dismiss" });
          return;
        }
        if (
          e.metaKey ||
          e.altKey ||
          e.ctrlKey ||
          s.exporting ||
          target.closest("input,textarea,select")
        )
          return;
        if (
          (e.key === "Enter" || e.key === " ") &&
          target.closest("svg [role=button]")
        ) {
          e.preventDefault();
          target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          return;
        }
        const next = e.key === "ArrowRight",
          prev = e.key === "ArrowLeft";
        let id = "";
        if (s.tab === "flow")
          id = next
            ? "next"
            : prev
              ? "prev"
              : e.key === " " && !target.closest("button")
                ? "play"
                : "";
        if (s.tab === "store" || s.tab === "travel")
          id = prev ? "undo" : next ? "redo" : "";
        if (id) {
          e.preventDefault();
          ctx.dispatch({ id });
        }
      },
      { signal },
    );
  }
  return {
    name: "camera",
    init(c) {
      ctx = c as PluginContext<State>;
    },
    handle(e) {
      switch (e.type) {
        case "listen":
          listen();
          return;
        case "focus":
          cancelAnimationFrame(animation);
          if (e.data === "reset" || (auto && e.data !== "reveal")) fit(true);
          else {
            // Keep manual zoom and pan on graph clicks. Reveal an offscreen
            // selection made from the message list or inspector.
            const rect = layer
              .querySelector<SVGRectElement>(".cause-node.current rect")
              ?.getBBox();
            if (rect) {
              const x = tx + k * (rect.x + rect.width / 2);
              const y = ty + k * (rect.y + rect.height / 2);
              if (
                x < 0 ||
                x > canvas.clientWidth ||
                y < inset ||
                y > canvas.clientHeight
              ) {
                tx += canvas.clientWidth / 2 - x;
                ty += (canvas.clientHeight + inset) / 2 - y;
                paint();
              }
            }
          }
          return;
        case "reflow":
          auto = true;
          move(0);
          return;
        case "move":
          move(Number(e.data));
          return;
        case "fit":
          fit();
          return;
        case "zoomIn":
          zoom(1.22);
          return;
        case "zoomOut":
          zoom(1 / 1.22);
          return;
        case "fullscreen":
          if (e.data) void workspace.requestFullscreen?.().catch(() => {});
          else if (document.fullscreenElement) void document.exitFullscreen();
          return;
      }
    },
    dispose() {
      observer?.disconnect();
      cancelAnimationFrame(animation);
    },
  };
}
