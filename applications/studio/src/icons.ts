// Only these icons are available to scenario documents.
export const nodeIcons: Record<string, string> = {
  monitor: "Screen",
  layout: "Dashboard",
  globe: "Web",
  code: "Code",
  database: "Database",
  userPlus: "Add user",
  shield: "Security",
  lock: "Lock",
  logOut: "Sign out",
  mail: "Email",
  cart: "Cart",
  package: "Package",
  file: "Document",
  calendar: "Calendar",
  clock: "Time",
  play: "Start",
  bolt: "Action",
  diagram: "Flow",
  check: "Success",
  warning: "Warning",
};

const paths: Record<string, string> = {
  pencil: "M4 16 16 4q2-2 4 0t0 4L8 20l-5 1ZM14 6l4 4",
  cart: "M2 3h3l3 13h11l3-9H6M10 20a1 1 0 1 0 .1 0M18 20a1 1 0 1 0 .1 0",
  package: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  clock: "M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",
  calendar: "M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18",
  play: "M6 4l13 8-13 8Z",
  stop: "M5 5h14v14H5Z",
  shield: "M12 3 4 6v5q0 7 8 10 8-3 8-10V6ZM8.5 12l2.5 2.5 5-5",
  monitor: "M4 4h16q1 0 1 1v11H3V5q0-1 1-1ZM12 16v4m-5 0h10",
  userPlus:
    "M10 3a4 4 0 1 0 .01 0M3 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1m-1-12h6m-3-3v6",
  mail: "M3 5h18v14H3ZM3 6l9 7 9-7",
  globe: "M12 2a10 10 0 1 0 .01 0M2 12h20M12 2q-8 10 0 20 8-10 0-20",
  database:
    "M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0v12a8 3.5 0 0 0 16 0V6M4 12a8 3.5 0 0 0 16 0",
  layout: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  logOut: "M11 3H4v18h7M9 12h12m-5-5 5 5-5 5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  chev: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  close: "M6 6l12 12M6 18 18 6",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  undo: "M8 5l-5 5 5 5M3 10h11q7 0 7 5t-7 5h-3",
  redo: "M16 5l5 5-5 5M21 10H10q-7 0-7 5t7 5h3",
  diagram: "M9 3h6v5H9ZM3 16h6v5H3ZM15 16h6v5h-6ZM12 8v4M6 16v-4h12v4",
  code: "M7 6l-6 6 6 6M17 6l6 6-6 6M14 4 10 20",
  download: "M12 3v12M7 10l5 5 5-5M4 15v5h16v-5",
  upload: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
  cursor: "M4 3l16 9-7 1-3 7Z",
  hand: "M6 12V6q1-3 3 0v5-8q1-2 3 0v8-7q1-2 3 0v7-5q1-2 3 0v6l2-2q3-1 2 2l-5 8H9L3 12q-1-4 3 0Z",
  check: "M12 2a10 10 0 1 0 .01 0M7 12l3.5 3.5L17 9",
  tick: "M4 12l5 5L20 6",
  warning: "M12 3 2 21h20ZM12 9v5m0 3v.2",
  sliders:
    "M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  eye: "M2 12q10-16 20 0-10 16-20 0M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  trash: "M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7",
  copy: "M9 9h12v12H9ZM5 15H3V3h12v2",
  link: "M11 7l3-3a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0m3 3-3 3a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  replay: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l4 2",
  file: "M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4",
  dot: "M12 7a5 5 0 1 0 .1 0",
  bolt: "M14 2 4 14h7l-1 8 10-13h-7Z",
  more: "M5 11a1 1 0 1 0 .1 0m6.9 0a1 1 0 1 0 .1 0m6.9 0a1 1 0 1 0 .1 0",
};
export function icons() {
  const style = document.createElement("style");
  style.textContent = Object.entries(paths)
    .map(([name, d]) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${["play", "stop", "more", "dot"].includes(name) ? "black" : "none"}" stroke="black" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
      return `[data-icon="${name}"]{--icon:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;
    })
    .join("\n");
  document.head.append(style);
}
