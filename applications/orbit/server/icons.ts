const paths: Record<string, string> = {
  music:
    "M9 17V6l12-3v12M9 9l12-3M9 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0Zm12-2a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0Z",
  play: "M7 4 20 12 7 20Z",
  next: "M5 5 16 12 5 19ZM19 5v14",
  home: "M3 9.5 12 2l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  chat: "M3 20.5 4.5 16A9 8.5 0 1 1 9 19.5ZM8 10h8m-8 4h5",
  people:
    "M15 20v-1a6 5 0 0 0-12 0v1M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-3a4 4 0 0 1 0 7m1 3a5 5 0 0 1 4 5v1",
  group:
    "M14 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM5 20v-1a6 6 0 0 1 12 0v1M4 6a3 3 0 0 0 0 6m14-6a3 3 0 0 1 0 6m-15 3-2 3m19-3 2 3",
  image:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 6M16 7a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z",
  calendar:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 14h1m3 0h1m-5 3h1",
  bookmark: "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5Z",
  heart: "M12 21 3.9 13A6 6 0 0 1 12 4.6 6 6 0 0 1 20.1 13Z",
  reply: "M4 21l1.4-4.1A9 8.7 0 1 1 10 20Z",
  share: "M3 19C3 10 8 8 13 8V3l8 8-8 8v-5c-5 0-7 2-10 5Z",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  bell: "M5 10a7 7 0 0 1 14 0c0 3 1 5 2 7H3c1-2 2-4 2-7Zm5 10a2.5 2.5 0 0 0 4 0",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  send: "M3 3 22 12 3 21l2-9ZM5 12h9",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  check: "m4 12 5 5L20 6",
  edit: "M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4",
  trash: "M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7",
  settings:
    "M10 3h4l1 2 3 1 2 3-1 3 1 3-2 3-3 1-1 2h-4l-1-2-3-1-2-3 1-3-1-3 2-3 3-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  globe:
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
};
export const iconCSS = Object.entries(paths)
  .map(([name, d]) => {
    const shape = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="black" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    );
    return `[data-i="${name}"]{--icon:url("data:image/svg+xml,${shape}")}`;
  })
  .join("\n");
