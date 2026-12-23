import type { Effect, Plugin } from "@pavlus/client";
import { Now } from "../app/parts.ts";
import type { Tour } from "../app/tour.ts";
import { VIEWS } from "../app/views/mod.ts";
import type { Details } from "./details.ts";
import { Stage } from "./stage.ts";

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

// Short chapters reserve space for their labels, so ticks are not evenly spaced.
// Split each gap halfway and keep the hit areas stable throughout the drag.
function bindScrubber(
  input: HTMLInputElement,
  seek: (step: number) => void,
  signal: AbortSignal,
) {
  let edges: number[] = [];
  function move(event: PointerEvent) {
    if (!input.hasPointerCapture(event.pointerId)) return;
    const index = edges.findIndex((edge) => event.clientX < edge);
    seek(index === -1 ? edges.length : index);
  }
  input.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      input.focus({ preventScroll: true });
      input.setPointerCapture(event.pointerId);
      const ticks = Array.from(
        $("track").querySelectorAll(".ticks span"),
        (el) => el.getBoundingClientRect(),
      );
      edges = ticks.slice(1).map((tick, i) => (ticks[i].right + tick.left) / 2);
      move(event);
    },
    { signal },
  );
  input.addEventListener("pointermove", move, { signal });
  input.addEventListener("pointerup", move, { signal });
}

/** Lights everything that came from the same field, and dims the rest. */
function point(target: Element | null): void {
  const root = $("stage");
  for (const e of root.querySelectorAll(".is-rel"))
    e.classList.remove("is-rel");
  const from = target?.closest<HTMLElement>("[data-n]");
  if (!from || from.matches(".card, .box, .form")) return;
  const { n, f } = from.dataset;
  if (!f) return;
  const bare = f.replace(/\.test$/, "");
  for (const e of root.querySelectorAll<HTMLElement>(
    `[data-n="${n}"][data-f]`,
  )) {
    const g = e.dataset.f!;
    if (g === f || g.replace(/\.test$/, "") === bare) e.classList.add("is-rel");
  }
}

/** Which nodes read this name: what could change if the field did. */
function probe(name: string | null, t: Tour): void {
  const root = $("stage");
  root.classList.toggle("is-probing", name !== null);
  for (const e of root.querySelectorAll(".is-hot"))
    e.classList.remove("is-hot");
  if (name === null) return;

  for (const e of root.querySelectorAll<HTMLElement>("[data-n]")) {
    const [u, nid] = e.dataset.n!.split(":").map(Number);
    if (u !== t.main.index) continue;
    if (t.units[u].nodes.get(nid)?.reads.includes(name))
      e.classList.add("is-hot");
  }
  for (const e of root.querySelectorAll<SVGElement>(
    `path[data-root="${name}"]`,
  ))
    e.classList.add("is-hot");
  root.querySelector(`[data-probe="${name}"]`)?.classList.add("is-hot");
}

export function diagramStage(): Plugin<Effect> {
  const listeners = new AbortController();
  const { signal } = listeners;
  let stage: Stage;
  function show(state: Details, prev?: Details) {
    const { tour, step, view, speed, draft } = state;
    if (draft && !prev?.draft) $<HTMLDialogElement>("writer").showModal();
    if (prev?.tour === tour && prev.step === step && prev.view === view) return;
    if (prev?.tour !== tour) {
      const strip = $("lessons");
      const current = strip.querySelector<HTMLElement>("[aria-current=true]")!;
      strip.scrollLeft =
        current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2;
    }
    // The trace contains formatted code and emphasis alongside its plain title.
    const s = tour.steps[step];
    $("say").querySelector(".tell")!.innerHTML = s.text;
    if (s.key) $("say").querySelector(".key p")!.innerHTML = s.key;
    const near =
      prev?.tour === tour &&
      prev.view === view &&
      Math.abs(prev.step - step) === 1;
    $("stage").classList.remove("is-probing");
    stage.paint(VIEWS[view].draw(new Now(tour, step)), near ? speed : 0);
  }
  let current: Details;
  return {
    handle(effect, dispatch) {
      if (effect.type === "mounted" || effect.type === "painted")
        current = effect.next as Details;
      if (effect.type === "painted")
        return show(current, effect.prev as Details);
      if (effect.type !== "mounted") return;
      const root = $("stage");
      stage = new Stage(root);
      const scrub = $<HTMLInputElement>("scrub");
      bindScrubber(
        scrub,
        (payload) => dispatch({ id: "scrub", payload }),
        signal,
      );
      root.addEventListener("pointerover", (e) => point(e.target as Element), {
        signal,
      });
      root.addEventListener("pointerleave", () => point(null), { signal });
      root.addEventListener(
        "click",
        (event) => {
          const item = (event.target as Element).closest<HTMLElement>(
            "[data-go],[data-probe]",
          );
          if (!item) return;
          if (item.dataset.go)
            dispatch({ id: "go", payload: Number(item.dataset.go) });
          else if (item.dataset.probe)
            probe(
              item.classList.contains("is-hot") ? null : item.dataset.probe,
              current.tour,
            );
        },
        { signal },
      );
      document.addEventListener(
        "keydown",
        (event) => {
          if (
            current.draft ||
            event.target instanceof HTMLSelectElement ||
            (event.target === scrub && event.key.startsWith("Arrow")) ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey
          )
            return;
          if (event.key === "ArrowRight") dispatch({ id: "next" });
          else if (event.key === "ArrowLeft") dispatch({ id: "back" });
          else if (
            event.key === " " &&
            (event.target as Element).tagName !== "BUTTON"
          )
            dispatch({ id: "play" });
          else if (/^[1-5]$/.test(event.key))
            dispatch({ id: "view", payload: Number(event.key) - 1 });
          else return;
          event.preventDefault();
        },
        { signal },
      );
      show(current);
      document.fonts?.ready.then(() => {
        if (!signal.aborted) stage.wire();
      });
    },
    dispose() {
      listeners.abort();
      stage?.dispose();
    },
  };
}
