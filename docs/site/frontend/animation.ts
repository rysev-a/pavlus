import type { Effect, Plugin } from "@pavlus/client";
import type { FlowStep } from "../scripts/diagrams.ts";

const colors: Record<string, string> = {
  msg: "#93c5fd",
  fx: "#c4b5fd",
  net: "#67e8f9",
  state: "#6ee7b7",
  dom: "#fcd34d",
};
const element = (id: string) => document.getElementById(id)!;

// The compiler emits the SVG at build time. This plugin owns only its
// moving parts. Playback and the caption belong to the Pavlus component.
export function animation(steps: FlowStep[]): Plugin<Effect> {
  const svg = element("flowviz-svg");
  const packet = element("fv-packet");
  const dots = element("fv-dots-g");
  const nodes = svg.querySelectorAll<SVGRectElement>("rect[data-node]");
  const server = svg.querySelector('[data-node="server"]')!;
  let frame = 0;
  let flash = 0;
  const stopFlash = () => {
    server.classList.remove("on");
    element("fv-led").setAttribute("fill", "#cbd5e1");
    element("tb-url-pill").setAttribute("stroke", "#d4d9e0");
  };
  function draw(index: number, instant: boolean) {
    cancelAnimationFrame(frame);
    clearTimeout(flash);
    stopFlash();
    const step = steps[index];
    for (const node of nodes)
      node.classList.toggle(
        "lit",
        node.dataset.node === step.from || node.dataset.node === step.to,
      );
    Array.from(dots.children).forEach((dot, i) =>
      dot.classList.toggle("on", i === index),
    );
    element("tb-step").textContent = `${index + 1}/${steps.length}`;
    if (step.flash) {
      server.classList.add("on");
      element("fv-led").setAttribute("fill", "#16a34a");
    }
    if (step.browser?.url)
      element("tb-url-pill").setAttribute("stroke", "#4f46e5");
    flash = window.setTimeout(stopFlash, 1300);
    // Reconstruct from the start on seeks. Each frame only records its changes.
    const history = steps.slice(0, index + 1).map((s) => s.browser);
    const browser = history.reduce<NonNullable<FlowStep["browser"]>>(
      (b, item) => ({ ...b, ...item }),
      {},
    );
    const commits = history.filter((b) => b?.store).length;
    function land() {
      element("tb-tl-info").textContent =
        `state #${commits} — ${browser.store}`;
      element("tb-url").textContent = "localhost:3000" + browser.url;
      for (const g of svg.querySelectorAll("g[data-view]"))
        g.setAttribute(
          "display",
          g.getAttribute("data-view") === browser.view ? "inline" : "none",
        );
      for (const n of svg.querySelectorAll("text[data-nav]")) {
        const active =
          n.getAttribute("data-nav") ===
          (browser.view === "home" ? "overview" : "users");
        n.setAttribute("fill", active ? "#1d4ed8" : "#667085");
        n.setAttribute("font-weight", active ? "700" : "400");
      }
      const { t, m } = browser.dbg!;
      element("tb-chip").textContent = t;
      element("tb-chip").setAttribute("fill", colors[t] ?? "#cbd5e1");
      element("tb-dbg").textContent = m;
    }
    packet.setAttribute("fill", step.color);
    const points = step.fly?.map((f) => f.p) ?? step.pts!;
    const place = (x: number, y: number) => {
      packet.setAttribute("cx", String(x));
      packet.setAttribute("cy", String(y));
      packet.setAttribute("opacity", "1");
    };
    if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place(...points[points.length - 1]);
      return land();
    }
    const lengths = points
      .slice(1)
      .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
    const total = lengths.reduce((sum, d) => sum + d, 0);
    const durations = lengths.map((d, i) =>
      step.fly ? (step.fly[i + 1].jump ? 0 : 420) : (650 * d) / total,
    );
    let leg = 0;
    let start = performance.now();
    function move(now: number) {
      while (
        leg < durations.length &&
        (!durations[leg] || now - start >= durations[leg])
      ) {
        start += durations[leg++];
      }
      if (leg === durations.length) {
        place(...points[leg]);
        return land();
      }
      const t = Math.max(0, (now - start) / durations[leg]);
      const f = t * t * (3 - 2 * t);
      const [x, y] = points[leg],
        [u, v] = points[leg + 1];
      place(x + (u - x) * f, y + (v - y) * f);
      frame = requestAnimationFrame(move);
    }
    move(start);
  }
  return {
    init(dispatch) {
      let x = 1032;
      steps.forEach((s, i) => {
        if (i > 0 && s.phase !== steps[i - 1].phase) x += 12;
        const dot = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "circle",
        );
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", "532");
        dot.setAttribute("r", "5.5");
        dot.setAttribute("stroke-width", "1.5");
        dot.setAttribute("stroke", s.browser?.store ? "#16a34a" : "#334155");
        dot.setAttribute("fill", s.browser?.store ? "#16a34a" : "#0b1220");
        const title = document.createElementNS(dot.namespaceURI, "title");
        title.textContent = s.phase + " — " + s.label;
        dot.append(title);
        dot.addEventListener("click", () =>
          dispatch({ id: "jump", payload: i }),
        );
        dots.append(dot);
        x += 23;
      });
    },
    handle(effect) {
      if (effect.type !== "mounted" && effect.type !== "painted") return;
      const { step } = effect.next as { step: number };
      if (effect.type === "mounted") draw(step, true);
      if (
        effect.type === "painted" &&
        (effect.prev as { step: number }).step !== step
      )
        draw(step, false);
    },
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(flash);
      dots.replaceChildren();
    },
  };
}
