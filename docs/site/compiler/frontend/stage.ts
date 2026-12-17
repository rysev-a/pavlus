/**
 * Puts a drawing on the stage and animates the difference to the last one.
 *
 * A diagram is a string of HTML; nothing in it says how to move. The stage
 * compares elements by `data-k`: one that was there before slides from its old
 * place, a new one with `data-from` flies in from the first of those keys that
 * can be seen, any other new one fades in. `data-wire` pairs become curves.
 */
const DURATION = 620;
const EASE = "cubic-bezier(.45,.05,.2,1)";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  seen: boolean;
}

const calm = (): boolean =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export class Stage {
  private readonly root: HTMLElement;
  private readonly scene: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly air: HTMLElement;
  private running: Animation[] = [];
  private frame = 0;
  private turn = 0;
  private readonly resize: ResizeObserver;
  private readonly onScroll = () => this.wire();

  constructor(root: HTMLElement) {
    this.root = root;
    this.scene = document.createElement("div");
    this.scene.className = "scene";
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "wires");
    this.svg.setAttribute("aria-hidden", "true");
    this.air = document.createElement("div");
    this.air.className = "air";
    root.append(this.scene, this.svg, this.air);
    root.addEventListener("scroll", this.onScroll, true);
    this.resize = new ResizeObserver(() => this.wire());
    this.resize.observe(root);
  }

  dispose(): void {
    this.turn++;
    this.resize.disconnect();
    this.root.removeEventListener("scroll", this.onScroll, true);
    cancelAnimationFrame(this.frame);
    for (const animation of this.running) animation.cancel();
  }

  /** Draws `html`; `speed` 0 means without animation. */
  paint(html: string, speed: number): void {
    const turn = ++this.turn;
    for (const a of this.running) a.cancel();
    this.running = [];
    this.air.textContent = "";
    const before = this.boxes();
    const scrolls = new Map<string, [number, number]>();
    for (const s of this.scene.querySelectorAll<HTMLElement>("[data-scroll]"))
      scrolls.set(s.dataset.scroll!, [s.scrollLeft, s.scrollTop]);
    this.scene.innerHTML = html;
    this.fit();
    for (const s of this.scene.querySelectorAll<HTMLElement>("[data-scroll]")) {
      const old = scrolls.get(s.dataset.scroll!);
      if (old) [s.scrollLeft, s.scrollTop] = old;
      this.reveal(s);
    }
    this.sideways();
    if (speed <= 0 || calm()) {
      this.wire();
      return;
    }
    this.move(before, speed);
    const end = performance.now() + (DURATION * 2.6) / speed;
    const follow = (): void => {
      if (turn !== this.turn) return;
      this.wire();
      if (performance.now() < end) this.frame = requestAnimationFrame(follow);
    };
    cancelAnimationFrame(this.frame);
    follow();
  }

  /** Makes a wide drawing smaller, as far as it can still be read. */
  private fit(): void {
    for (const e of this.scene.querySelectorAll<HTMLElement>("[data-fit]")) {
      const box = e.closest<HTMLElement>(".scroll")!;
      const w = (box.clientWidth - 24) / e.scrollWidth;
      const h = (box.clientHeight - 24) / e.scrollHeight;
      const z = Math.min(1, Math.max(0.74, w), Math.max(0.8, h));
      if (z < 1) e.style.zoom = z.toFixed(3);
    }
  }

  /** On a narrow screen the stations stand in a row: go to the lit one. */
  private sideways(): void {
    const row = this.scene.querySelector<HTMLElement>(
      ".belt, .wired, .forms, .two",
    );
    if (!row || row.scrollWidth <= row.clientWidth + 4) return;
    const lit = [
      ...row.querySelectorAll<HTMLElement>(".is-new, .is-on"),
    ].filter((e) => e.offsetParent && !e.classList.contains("sl"));
    const panel = row.matches(".wired")
      ? row.querySelector<HTMLElement>(".c-boxes")
      : lit[lit.length - 1]?.closest<HTMLElement>(".panel");
    if (panel)
      row.scrollLeft +=
        panel.getBoundingClientRect().left -
        row.getBoundingClientRect().left -
        (row.clientWidth - panel.offsetWidth) / 2;
  }

  /** Scrolls a box so that what is lit in it can be seen. */
  private reveal(box: HTMLElement): void {
    const all = [
      ...box.querySelectorAll<HTMLElement>(".is-on, .is-new, .is-here"),
    ].filter(
      (e) =>
        e.closest("[data-scroll]") === box &&
        e.offsetParent &&
        !e.closest("thead, .top-state"),
    );
    // the smallest lit things, not the row or the card they are in
    const lit = all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    if (!lit.length) return;
    const b = box.getBoundingClientRect();
    const first = lit[0].getBoundingClientRect();
    let bottom = first.bottom;
    for (const e of lit) {
      const r = e.getBoundingClientRect();
      if (r.bottom - first.top < b.height - 24)
        bottom = Math.max(bottom, r.bottom);
    }
    const pad = 12;
    // a header that stays on top covers the first lines
    const top =
      pad +
      (box.querySelector<HTMLElement>("thead, .top-state")?.offsetHeight ?? 0);
    if (first.top < b.top + top) box.scrollTop -= b.top + top - first.top;
    else if (bottom > b.bottom - pad)
      box.scrollTop += Math.min(
        bottom - b.bottom + pad,
        first.top - b.top - top,
      );
    if (first.left < b.left + pad || first.right > b.right - pad)
      box.scrollLeft +=
        first.width > b.width
          ? first.left - b.left - pad
          : (first.left + first.right) / 2 - (b.left + b.right) / 2;
  }

  /** The part of the screen an element can be seen in. */
  private clip(e: Element): DOMRect {
    const box = e.parentElement?.closest(".scroll");
    return (box ?? this.root).getBoundingClientRect();
  }

  private box(e: Element): Box {
    const r = e.getBoundingClientRect();
    const c = this.clip(e);
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return {
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      seen:
        r.width > 0 &&
        x >= c.left - 4 &&
        x <= c.right + 4 &&
        y >= c.top - 4 &&
        y <= c.bottom + 4,
    };
  }

  /** Where a wire meets an element: for a field, the side of its card. */
  private edge(e: HTMLElement): Box {
    const b = this.box(e);
    const card = e.matches(".it") ? e.closest(".card") : null;
    if (!card) return b;
    const c = card.getBoundingClientRect();
    return { ...b, x: c.left, w: c.width };
  }

  private boxes(): Map<string, Box> {
    const map = new Map<string, Box>();
    for (const e of this.scene.querySelectorAll<HTMLElement>("[data-k]"))
      if (!map.has(e.dataset.k!)) map.set(e.dataset.k!, this.box(e));
    return map;
  }

  private animate(
    e: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ): void {
    this.running.push(e.animate(frames, options));
  }

  private move(before: Map<string, Box>, speed: number): void {
    const time = DURATION / speed;
    const all = [...this.scene.querySelectorAll<HTMLElement>("[data-k]")];
    const after = new Map<HTMLElement, Box>();
    const byKey = new Map<string, Box>();
    for (const e of all) {
      const b = this.box(e);
      after.set(e, b);
      if (!byKey.has(e.dataset.k!)) byKey.set(e.dataset.k!, b);
    }
    const arrivals: HTMLElement[] = [];
    const shift = new Map<HTMLElement, { x: number; y: number }>();
    for (const e of all) {
      const old = before.get(e.dataset.k!);
      const now = after.get(e)!;
      if (!old) {
        if (now.w > 0) arrivals.push(e);
        continue;
      }
      if (e.dataset.flip === undefined || now.w === 0 || old.w === 0) continue;
      const up = e.parentElement?.closest<HTMLElement>("[data-flip]");
      const carried = (up && shift.get(up)) ?? { x: 0, y: 0 };
      const x = old.x - now.x;
      const y = old.y - now.y;
      shift.set(e, { x, y });
      const dx = x - carried.x;
      const dy = y - carried.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      this.animate(
        e,
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: time, easing: EASE },
      );
    }
    const fly: { e: HTMLElement; from: Box }[] = [];
    const fade: HTMLElement[] = [];
    for (const e of arrivals) {
      const now = after.get(e)!;
      const from = (e.dataset.from ?? "")
        .split(" ")
        .map((k) => (byKey.get(k)?.seen ? byKey.get(k) : before.get(k)))
        .find((b): b is Box => b?.seen === true);
      if (from && now.seen && Math.hypot(from.x - now.x, from.y - now.y) > 6)
        fly.push({ e, from });
      // what is inside something that fades in comes with it
      else if (!arrivals.some((a) => a !== e && a.contains(e))) fade.push(e);
    }
    const gap = Math.min(90, 900 / Math.max(1, fly.length)) / speed;
    fly.forEach(({ e, from }, i) => {
      const wave = Number(e.dataset.wave ?? 0);
      const delay = i * gap + wave * time * 0.9;
      const now = after.get(e)!;
      const ghost = e.cloneNode(true) as HTMLElement;
      ghost.classList.add("ghost");
      ghost.removeAttribute("data-k");
      const root = this.root.getBoundingClientRect();
      const font = getComputedStyle(e);
      ghost.style.cssText += `;left:${now.x - root.left}px;top:${now.y - root.top}px;width:${now.w}px;height:${now.h}px;font:${font.font};color:${font.color}`;
      const zoom = e.closest<HTMLElement>("[data-fit]")?.style.zoom;
      if (zoom) {
        const z = Number(zoom);
        ghost.style.zoom = zoom;
        ghost.style.left = `${(now.x - root.left) / z}px`;
        ghost.style.top = `${(now.y - root.top) / z}px`;
        ghost.style.width = `${now.w / z}px`;
        ghost.style.height = `${now.h / z}px`;
      }
      this.air.append(ghost);
      const dx = from.x + from.w / 2 - (now.x + now.w / 2);
      const dy = from.y + from.h / 2 - (now.y + now.h / 2);
      const lift = -Math.min(34, Math.hypot(dx, dy) * 0.12);
      this.animate(
        ghost,
        [
          { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 },
          {
            transform: `translate(${dx}px, ${dy}px)`,
            opacity: 1,
            offset: 0.08,
          },
          {
            transform: `translate(${dx * 0.45}px, ${dy * 0.45 + lift}px) scale(1.07)`,
            opacity: 1,
            offset: 0.5,
          },
          { transform: "none", opacity: 1 },
        ],
        { duration: time * 1.25, delay, easing: EASE, fill: "backwards" },
      );
      const last = this.running[this.running.length - 1];
      last.finished.then(() => ghost.remove()).catch(() => ghost.remove());
      this.animate(e, [{ opacity: 0 }, { opacity: 0 }], {
        duration: time * 1.25 + delay,
      });
    });
    const step = Math.min(45, 700 / Math.max(1, fade.length)) / speed;
    fade.forEach((e, i) => {
      const inline = getComputedStyle(e).display === "inline";
      this.animate(
        e,
        [
          { opacity: 0, ...(inline ? {} : { transform: "translateY(7px)" }) },
          { opacity: 1, ...(inline ? {} : { transform: "none" }) },
        ],
        {
          duration: time * 0.8,
          delay: i * step,
          easing: EASE,
          fill: "backwards",
        },
      );
    });
  }

  /** Draws the wires where their ends are right now. */
  wire(): void {
    const root = this.root.getBoundingClientRect();
    this.svg.setAttribute("viewBox", `0 0 ${root.width} ${root.height}`);
    const ends = new Map<string, HTMLElement>();
    for (const e of this.scene.querySelectorAll<HTMLElement>("[data-k]"))
      if (!ends.has(e.dataset.k!)) ends.set(e.dataset.k!, e);
    const paths: string[] = [];
    for (const w of this.scene.querySelectorAll<HTMLElement>("[data-wire]")) {
      const [a, b] = w.dataset.wire!.split(">").map((k) => ends.get(k));
      if (!a || !b) continue;
      const p = this.edge(a);
      const q = this.edge(b);
      if (!p.seen || !q.seen) continue;
      const x = (v: number): string => (v - root.left).toFixed(1);
      const y = (v: number): string => (v - root.top).toFixed(1);
      let d: string;
      if (w.dataset.dir === "v") {
        const [x1, y1] = [p.x + p.w / 2, p.y + p.h];
        const [x2, y2] = [q.x + q.w / 2, q.y];
        const m = (y1 + y2) / 2;
        d = `M${x(x1)} ${y(y1)}C${x(x1)} ${y(m)} ${x(x2)} ${y(m)} ${x(x2)} ${y(y2)}`;
      } else {
        const right = q.x > p.x;
        const [x1, y1] = [right ? p.x + p.w : p.x, p.y + p.h / 2];
        const [x2, y2] = [right ? q.x : q.x + q.w, q.y + q.h / 2];
        const bend = Math.max(18, Math.abs(x2 - x1) * 0.45) * (right ? 1 : -1);
        d = `M${x(x1)} ${y(y1)}C${x(x1 + bend)} ${y(y1)} ${x(x2 - bend)} ${y(y2)} ${x(x2)} ${y(y2)}`;
      }
      const name = w.dataset.root;
      paths.push(
        `<path class="w ${w.dataset.cls}"${name ? ` data-root="${name}"` : ""} d="${d}"/>`,
      );
    }
    this.svg.innerHTML = paths.join("");
  }
}
