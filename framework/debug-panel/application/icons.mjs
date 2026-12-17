const icons = {
  logo: "M2 6l10-4 10 4-10 5Z M2 11l10 5 10-5 M2 16l10 5 10-5",
  causality: "M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3M15 6h-3v12h3",
  isolate: "M2 9h6v6H2z M16 9h6v6h-6z M8 12h8 M5 5h14 M5 19h14",
  flow: "M8 3h8v6H8z M12 9v4 M5 16v-3h14v3 M2 16h6v5H2z M16 16h6v5h-6z",
  console: "M3 4h18v16H3z M6 9l3 3-3 3 M12 15h5",
  store: "M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5 M4 12c0 4 16 4 16 0",
  travel: "M3 4v6h6 M3 10a9 9 0 1 1 1 7 M12 7v5l3 2",
  module: "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10",
  application: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  refresh:
    "M21 3v6h-6 M3 21v-6h6 M21 9a9.5 9.5 0 0 0-17-2 M3 15a9.5 9.5 0 0 0 17 2",
  folder: "M2 6h8l2 2h10l-2 12H3z M4 12h16",
  download: "M12 3v12 M7 10l5 5 5-5 M3 15v5h18v-5",
  searchIcon: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M15 15l6 6",
  clear: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M6 18 18 6",
  close: "M6 6l12 12M18 6 6 18",
  side: "M3 4h18v16H3z M9 4v16",
  inspect: "M3 4h18v16H3z M15 4v16",
  full: "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",
  fit: "M3 9h6V3 M15 3v6h6 M21 15h-6v6 M9 21v-6H3",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  prev: "M6 5v14 M18 5l-9 7 9 7z",
  next: "M18 5v14 M6 5l9 7-9 7z",
  triangle: "M7 4v16l13-8z",
  pause: "M6 4h4v16H6z M14 4h4v16h-4z",
  context: "M9 3H7v6l-3 3 3 3v6h2 M15 3h2v6l3 3-3 3v6h-2",
  input: "M13 3h7v18h-7 M2 12h13 M9 6l6 6-6 6",
  output: "M11 3H4v18h7 M9 12h13 M16 6l6 6-6 6",
  copy: "M9 9h12v12H9z M15 6V3H3v12h3",
  down: "M5 8l7 7 7-7",
  right: "M8 5l7 7-7 7",
  message: "M4 4h16v13H9l-5 4z M8 9h8 M8 12h5",
  dot: "M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0",
  http: "M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0 M2 12h20 M12 2c5 5 5 15 0 20-5-5-5-15 0-20",
  corner: "M5 4v11h14 M14 10l5 5-5 5",
  undo: "M4 5v6h6M4 11Q18 2 20 19",
  redo: "M20 5v6h-6M20 11Q6 2 4 19",
  plugin: "M8 3v6m8-6v6M5 9h14v2a7 7 0 0 1-14 0zM12 18v4",
};
export default Object.entries(icons)
  .map(([name, d]) => {
    const shape = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}" stroke="black" stroke-width="${name === "logo" ? 2.7 : 1.85}" stroke-linecap="round" stroke-linejoin="round" fill="${["triangle", "pause", "prev", "next"].includes(name) ? "black" : "none"}"/></svg>`;
    return `.ico.${name}{--icon:url("data:image/svg+xml,${encodeURIComponent(shape)}")}`;
  })
  .join("\n");
