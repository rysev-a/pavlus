import type { Effect, Plugin } from "@pavlus/client";
import { literal } from "../app/deck.ts";
import { DECKS, EXHIBITS } from "../app/decks.ts";
import { change, page } from "../app/hello.ts";
import type { Snapshot } from "../app/memory.ts";
import { type LivePage, livePage } from "./live.ts";
import { type Backstage, open as backstage } from "./memory.ts";
import { Morph } from "./morph.ts";
import type { Slides } from "./slides.ts";

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

// The generated scenes have moving glyphs and their own instrumented DOM
// mounts. Keep those objects local to this plugin, outside the store.
export function slideStage(): Plugin<Effect, Slides> {
  const listeners = new AbortController();
  const { signal } = listeners;
  let morph: Morph;
  let speed = 1;
  /** The name on the page of the last slide of “Update”. */
  let shown = "Ann";
  /** The real page of the second deck, while its slide is open. */
  let live: LivePage | null = null;
  /** The page whose memory a slide of the decks about ids shows. */
  let inside: Backstage | null = null;

  /** Puts the real pages into the scene that is on the stage now. */
  function slot(page: Backstage): void {
    document
      .querySelectorAll(".scene:not(.is-leaving) .slot")
      .forEach((s, i) => s.append(page.roots[i]));
  }

  /** Draws the live slide again, from what the page and its notebook are now. */
  function redraw(page: Backstage, key: string): void {
    // the pressed button is drawn anew: the keyboard stays on it
    const pressed = (document.activeElement as HTMLElement | null)?.dataset.t;
    morph.paint(
      EXHIBITS[key].draw(...(page.snapshots() as [Snapshot, Snapshot?])),
      speed,
    );
    slot(page);
    if (pressed)
      document
        .querySelector<HTMLElement>(
          `.scene:not(.is-leaving) button[data-t="${pressed}"]`,
        )
        ?.focus({ preventScroll: true });
  }

  function paint(state: Slides, previous?: Slides) {
    speed = state.speed;
    if (previous?.deck === state.deck && state.at === previous.at) return;
    const b = DECKS[state.deck].beats[state.at];
    const animate =
      previous?.deck === state.deck && Math.abs(previous.at - state.at) === 1;
    if (b.title) $("words").innerHTML = b.text;
    live?.stop();
    live = null;
    inside = null;

    morph.paint(b.scene, animate ? speed : 0);
    shown = "Ann";
    const exhibit = document.querySelector<HTMLElement>(
      ".scene:not(.is-leaving) [data-memory]",
    );
    if (exhibit) {
      inside = backstage(EXHIBITS[exhibit.dataset.memory!]);
      slot(inside);
    }
    const mount = document.querySelector<HTMLElement>(
      ".scene:not(.is-leaving) #live-mount",
    );
    if (mount)
      live = livePage(mount, shown, (i, times) => {
        const out = $(`count-${i}`);
        out.textContent = `changed ${times} ${times === 1 ? "time" : "times"}`;
        out.classList.add("is-counted");
      });
  }

  /** The text of the page the generated `render` made. */
  const textOf = (html: string): string => {
    const p = document.createElement("template");
    p.innerHTML = html;
    return p.content.textContent ?? "";
  };

  function rename(name: string): void {
    const patches = live ? live.set(name) : change(shown, name);
    shown = name;
    for (const b of document.querySelectorAll<HTMLElement>("[data-name]"))
      b.setAttribute("aria-pressed", String(b.dataset.name === name));
    const out = $("live-patch");
    out.textContent = `patches: ${literal(patches)}`;
    const flash = (e: HTMLElement): void => {
      e.animate(
        [
          { opacity: 0, translate: "0 -10px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 420 / speed, easing: "ease-out" },
      );
    };
    flash(out);
    for (const p of patches) {
      // the fixed words are symbols that can fly: only the blank is written
      const now = $(live ? "live-word" : "live-name");
      if (p.op === "attr") now.textContent = p.value;
      else if (p.op === "text") now.textContent = name;
      flash(now);
    }
  }

  type Action = {
    set?: string;
    act?: string;
    name?: string;
    input?: string;
    memory?: string;
  };
  function example(action: Action) {
    if (action.input !== undefined)
      $("try-page").textContent = textOf(page(action.input));
    else if (action.name) rename(action.name);
    else if (inside && action.memory) {
      if (action.set) inside.set(JSON.parse(action.set));
      else if (action.act) inside.act(action.act);
      redraw(inside, action.memory);
    }
  }

  return {
    name: "scene",
    handle(effect, { getState, dispatch }) {
      if (effect.type === "example") return example(effect.payload as Action);
      if (effect.type === "painted")
        return paint(getState(), effect.prev as Slides);
      if (effect.type !== "mounted") return;
      const stage = $("stage");
      morph = new Morph(stage);
      paint(getState());
      stage.addEventListener(
        "input",
        (e) => {
          const t = e.target as HTMLInputElement;
          if (t.id === "try-name")
            dispatch({ id: "example", payload: { input: t.value } });
        },
        { signal },
      );
      function tap(e: Event) {
        const t = e.target as Element;
        const b = t.closest<HTMLElement>("button");
        if (b) {
          const { name, set, act } = b.dataset;
          const memory =
            b.closest<HTMLElement>("[data-memory]")?.dataset.memory;
          dispatch({ id: "example", payload: { name, set, act, memory } });
        } else if (
          !t.closest("a,input") &&
          getSelection()?.isCollapsed !== false &&
          !stage.querySelector(
            ".scene:not(.is-leaving) :is(input,[data-name],[data-set],[data-act])",
          )
        )
          dispatch({ id: "forward" });
      }
      stage.addEventListener("click", tap, { signal });
      $("caption").addEventListener("click", tap, { signal });
      let touch: { x: number; y: number } | null = null;
      stage.addEventListener(
        "touchstart",
        (e) => {
          touch =
            e.touches.length === 1
              ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
              : null;
        },
        { signal },
      );
      stage.addEventListener(
        "touchend",
        (e) => {
          if (!touch) return;
          const dx = e.changedTouches[0].clientX - touch.x;
          const dy = e.changedTouches[0].clientY - touch.y;
          touch = null;
          if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          e.preventDefault();
          dispatch({ id: dx > 0 ? "back" : "forward" });
        },
        { signal },
      );
      document.addEventListener(
        "keydown",
        (event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          const t = event.target as HTMLElement;
          if (
            t.tagName === "INPUT" ||
            (event.key === " " && t.tagName === "BUTTON")
          )
            return;
          const keys: Record<string, string> = {
            ArrowRight: "forward",
            PageDown: "forward",
            ArrowLeft: "back",
            PageUp: "back",
            Home: "start",
            End: "end",
            " ": "play",
          };
          const id = keys[event.key];
          if (id) {
            event.preventDefault();
            dispatch({ id });
          }
        },
        { signal },
      );
    },
    dispose() {
      listeners.abort();
      live?.stop();
    },
  };
}
