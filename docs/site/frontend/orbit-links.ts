import type { Plugin } from "@pavlus/client";

// Measure the actual buttons so that text zoom and the narrow layout keep
// the same endpoints. The overlay contains no user data or event handlers.
export function connectDiagram(root: Element): Plugin {
  let resize: ResizeObserver;
  function draw() {
    const svg = root.querySelector<SVGSVGElement>(".connections")!;
    const box = svg.getBoundingClientRect();
    const rect = (selector: string) => {
      const r = root.querySelector(selector)!.getBoundingClientRect();
      return {
        x: r.x - box.x,
        y: r.y - box.y,
        right: r.right - box.x,
        bottom: r.bottom - box.y,
        cx: r.x - box.x + r.width / 2,
        cy: r.y - box.y + r.height / 2,
      };
    };
    const [a, b] = [rect(".writer"), rect(".reader")];
    const [live, posts, db, feed] = ["socket", "posts", "db", "feed"].map(
      (name) => rect('[data-node="' + name + '"]'),
    );
    const stacked = a.bottom < live.y;
    const paths: string[] = [];
    const arrow = (
      id: string,
      d: string,
      label: string,
      x: number,
      y: number,
      angle = 0,
    ) => {
      paths.push(`<g class="wire ${id}">
        <path class="track" d="${d}"/><path class="dot" d="${d}" pathLength="1"/>
        <path class="tip" transform="translate(${x} ${y}) rotate(${angle})" d="M-8 -4L0 0-8 4Z"/>
        ${label}</g>`);
    };
    const label = (x: number, y: number, text: string) =>
      `<text x="${x}" y="${y}" text-anchor="middle">${text}</text>`;
    if (stacked) {
      const left = live.cx - 34,
        top = a.bottom + 24;
      arrow(
        "event",
        `M${left} ${a.bottom}V${live.y}`,
        label(left + 24, live.y - 9, "event"),
        left,
        live.y,
        90,
      );
      arrow(
        "other",
        `M${feed.cx + 35} ${feed.y}V${b.bottom}`,
        label(feed.cx + 9, top, "patch"),
        feed.cx + 35,
        b.bottom,
        -90,
      );
      arrow(
        "self",
        `M${feed.cx - 28} ${feed.y}V${top + 8}q0 -8 -8 -8H${live.cx + 40}q-8 0 -8 -8V${a.bottom}`,
        label((live.cx + feed.cx) / 2, top - 6, "patch"),
        live.cx + 32,
        a.bottom,
        -90,
      );
    } else {
      const top = live.y - 32;
      arrow(
        "event",
        `M${a.right} ${live.cy}H${live.x}`,
        label((a.right + live.x) / 2, live.cy - 9, "event"),
        live.x,
        live.cy,
      );
      arrow(
        "other",
        `M${feed.right} ${feed.cy}H${b.x}`,
        label((feed.right + b.x) / 2, feed.cy - 9, "patch"),
        b.x,
        feed.cy,
      );
      arrow(
        "self",
        `M${feed.cx} ${feed.y}V${top + 10}q0 -10 -10 -10H${a.cx + 10}q-10 0 -10 10V${a.y}`,
        label((feed.cx + a.cx) / 2, top - 7, "patch"),
        a.cx,
        a.y,
        90,
      );
    }
    arrow(
      "dispatch",
      `M${live.cx} ${live.bottom}V${posts.y}`,
      label(live.cx + 33, (live.bottom + posts.y) / 2 + 4, "dispatch"),
      live.cx,
      posts.y,
      90,
    );
    arrow(
      "query",
      `M${posts.right} ${posts.cy}H${db.x}`,
      label((posts.right + db.x) / 2, posts.cy - 9, "SQL"),
      db.x,
      posts.cy,
    );
    arrow(
      "rows",
      `M${db.cx} ${db.y}V${feed.bottom}`,
      label(db.cx + 23, (db.y + feed.bottom) / 2 + 4, "rows"),
      db.cx,
      feed.bottom,
      -90,
    );
    svg.innerHTML = paths.join("");
  }
  return {
    name: "connectors",
    handle(e) {
      if (e.type === "mounted") {
        resize = new ResizeObserver(draw);
        resize.observe(root.querySelector(".network")!);
        draw();
      }
      if (e.type === "painted") {
        const pre = root.querySelector("pre")!;
        pre.scrollTop = pre.scrollLeft = 0;
      }
    },
    dispose() {
      resize?.disconnect();
    },
  };
}
