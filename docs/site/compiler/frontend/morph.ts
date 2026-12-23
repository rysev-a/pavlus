/**
 * Shows a scene and moves the last one into it.
 *
 * A scene is a string of HTML. Three attributes say what can move:
 * - `data-g` a symbol of the template. The same symbol keeps flying from scene
 *   to scene, whatever it is a part of; `data-at` names its place, so that a
 *   copy can stay behind.
 * - `data-k` a box. It is painted by its `::before`, so it can change its size
 *   around the letters without stretching them.
 * - `data-t` any other piece of text. It fades in when it is new.
 * `data-d` is a delay in milliseconds. Of several copies of a symbol the one
 * inside `data-lead` flies on; without it, the last one.
 */
const TIME = 720;
const EASE = "cubic-bezier(.5,.05,.15,1)";

interface Spot {
  e: HTMLElement;
  x: number;
  y: number;
  size: number;
  color: string;
}
interface Frame {
  r: DOMRect;
  fill: string;
  edge: string;
}

const calm = (): boolean =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

const each = (root: Element, attr: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(`[data-${attr}]`),
];

function spot(e: HTMLElement): Spot {
  const r = e.getBoundingClientRect();
  const css = getComputedStyle(e);
  // in the middle of a flight the letter is scaled
  const scale = e.offsetHeight ? r.height / e.offsetHeight : 1;
  return {
    e,
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    size: Number.parseFloat(css.fontSize) * scale,
    color: css.color,
  };
}

function frame(e: HTMLElement): Frame {
  const css = getComputedStyle(e, "::before");
  return {
    r: e.getBoundingClientRect(),
    fill: css.backgroundColor,
    edge: css.borderColor,
  };
}

export class Morph {
  private readonly root: HTMLElement;
  private scene: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.scene = document.createElement("div");
    root.append(this.scene);
  }

  /** `speed` 0 means at once. */
  paint(html: string, speed: number): void {
    for (const old of this.root.querySelectorAll(".is-leaving")) old.remove();
    const old = this.scene;
    const moving = speed > 0 && !calm();
    const letters = each(old, "g").map(spot);
    const boxes = new Map(
      each(old, "k").map((e) => [e.dataset.k, { e, ...frame(e) }]),
    );
    const texts = new Map(each(old, "t").map((e) => [e.dataset.t, spot(e)]));

    this.scene = document.createElement("div");
    this.scene.className = moving ? "scene" : "scene is-still";
    this.scene.innerHTML = html;
    if (!moving) {
      old.replaceWith(this.scene);
      return;
    }
    this.root.style.setProperty("--speed", String(speed));
    old.classList.add("is-leaving");
    old.inert = true;
    old.after(this.scene);

    const wait = (e: HTMLElement, more = 0): number =>
      (Number(e.dataset.d ?? 0) + more) / speed;
    const time = TIME / speed;

    /* ---------------------------------------------------------- letters */
    const now = each(this.scene, "g").map(spot);
    const from = new Map<Spot, Spot>();
    const left = new Set(letters);
    for (const n of now) {
      const same = letters.find(
        (o) =>
          o.e.dataset.g === n.e.dataset.g && o.e.dataset.at === n.e.dataset.at,
      );
      if (!same) continue;
      from.set(n, same);
      left.delete(same);
    }
    for (const n of now) {
      if (from.has(n)) continue;
      // first a copy whose place is gone, then the latest of those that stay
      const copies = letters.filter((o) => o.e.dataset.g === n.e.dataset.g);
      const gone = copies.filter((o) => left.has(o));
      const best =
        gone.find((o) => o.e.closest("[data-lead]")) ??
        gone.pop() ??
        copies.pop();
      if (best) from.set(n, best);
    }
    /** A letter in a box that was here before travels with the box. */
    const rides = (e: HTMLElement): boolean => {
      const k = e.parentElement?.closest<HTMLElement>("[data-k]");
      return (
        k !== null &&
        k !== undefined &&
        !k.matches(".tile, .basket") &&
        boxes.has(k.dataset.k)
      );
    };
    /**
     * A copy that waits for its turn stands where it comes from. That is fine
     * on a symbol that stays there; elsewhere the copy has to be invisible.
     */
    const users = new Map<Spot, Spot[]>();
    for (const [n, o] of from) users.set(o, [...(users.get(o) ?? []), n]);
    const hides = (o: Spot, delay: number): boolean => {
      const all = users.get(o)!;
      return (
        delay * speed > 300 &&
        all.length > 1 &&
        !all.some((n) => Math.hypot(n.x - o.x, n.y - o.y) < 2)
      );
    };
    /** Which way a word goes as a whole. */
    const way = new Map<Element, number>();
    for (const [n, o] of from) {
      const w = n.e.closest(".run, .row");
      if (w) way.set(w, (way.get(w) ?? 0) + n.x - o.x);
    }
    /** Letters of one word start one after another, the front one first. */
    const turn = (n: Spot): number => {
      const w = n.e.closest(".run, .row");
      if (!w) return 0;
      const all = each(w, "g");
      const i = all.indexOf(n.e);
      return (way.get(w)! > 0 ? all.length - 1 - i : i) * 16;
    };
    for (const n of now) {
      const o = from.get(n);
      if (!o) {
        n.e.animate(
          [
            { opacity: 0, transform: "scale(.6)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: time / 2,
            delay: wait(n.e, 250),
            easing: EASE,
            fill: "backwards",
          },
        );
        continue;
      }
      o.e.style.visibility = "hidden";
      const dx = o.x - n.x;
      const dy = o.y - n.y;
      const scale = o.size / n.size;
      const far = Math.hypot(dx, dy);
      if (far < 1 && Math.abs(scale - 1) < 0.01 && o.color === n.color)
        continue;
      const along = rides(n.e);
      const delay = wait(n.e, far < 1 || along ? 0 : turn(n));
      n.e.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
            color: o.color,
          },
          { transform: "none", color: n.color },
        ],
        { duration: time, delay, easing: EASE, fill: "backwards" },
      );
      if (hides(o, delay))
        n.e.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, {}], {
          duration: time,
          delay,
          fill: "backwards",
        });
      if (far > 40 && !along)
        n.e.animate(
          [
            { translate: "0 0", easing: "ease-out" },
            {
              translate: `0 ${-Math.min(46, far * 0.14)}px`,
              easing: "ease-in",
            },
            { translate: "0 0" },
          ],
          { duration: time, delay },
        );
    }

    /* ------------------------------------------------------------ boxes */
    for (const e of each(this.scene, "k")) {
      const n = frame(e);
      const o = boxes.get(e.dataset.k);
      const options = {
        duration: time,
        delay: wait(e),
        easing: EASE,
        fill: "backwards" as const,
        pseudoElement: "::before",
      };
      if (!o) {
        e.animate(
          [
            { opacity: 0, transform: "scale(.94)" },
            { opacity: 1, transform: "none" },
          ],
          { ...options, duration: time * 0.7, delay: wait(e, 160) },
        );
        continue;
      }
      o.e.classList.add("is-kept");
      const inset = [
        o.r.top - n.r.top,
        n.r.right - o.r.right,
        n.r.bottom - o.r.bottom,
        o.r.left - n.r.left,
      ];
      if (
        inset.every((v) => Math.abs(v) < 1) &&
        o.fill === n.fill &&
        o.edge === n.edge
      )
        continue;
      e.animate(
        [
          {
            inset: inset.map((v) => `${v}px`).join(" "),
            backgroundColor: o.fill,
            borderColor: o.edge,
          },
          { inset: "0px", backgroundColor: n.fill, borderColor: n.edge },
        ],
        options,
      );
    }

    /* ------------------------------------------------------------- text */
    for (const e of each(this.scene, "t")) {
      const o = texts.get(e.dataset.t);
      if (!o) {
        e.animate(
          [
            { opacity: 0, translate: "0 8px" },
            { opacity: 1, translate: "0 0" },
          ],
          {
            duration: time * 0.6,
            delay: wait(e, 200),
            easing: EASE,
            fill: "backwards",
          },
        );
        continue;
      }
      o.e.style.visibility = "hidden";
      const n = spot(e);
      const dx = o.x - n.x;
      const dy = o.y - n.y;
      const scale = o.size / n.size;
      if (Math.hypot(dx, dy) < 1 && Math.abs(scale - 1) < 0.01) continue;
      e.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
          { transform: "none" },
        ],
        { duration: time, delay: wait(e), easing: EASE, fill: "backwards" },
      );
    }

    old
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 220 / speed,
        fill: "forwards",
      })
      .finished.then(
        () => old.remove(),
        () => old.remove(),
      );
  }
}
