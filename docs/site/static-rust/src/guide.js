function update(set) {
  return { plugin: "store", type: "apply", changes: { set, remove: [], splice: [] } };
}

export default function guide(message, state, children) {
  switch (message.id) {
    case "show":
      return [
        update({ status: "Loading files.js…" }),
        {
          plugin: "modules",
          type: "load",
          name: "files",
          onSuccess: "files.ready",
          onError: "files.failed",
        },
      ];
    case "files.failed":
      return [update({ status: "Could not load files.js. Try again." })];
    case "hide":
      return [
        { plugin: "modules", type: "unload", name: "files" },
        update({ open: false, files: [] }),
      ];
    case "reload":
      return [{ plugin: "timings", type: "reload" }];
    case "paint":
    case "files.ready":
      return [{ plugin: "timings", type: "measure" }];
    case "measured": {
      const { entries } = message;
      const bytes = (suffix) =>
        entries
          .filter((row) => row.name.endsWith(suffix))
          .reduce((n, row) => n + row.transfer, 0)
          .toLocaleString("en-US") + " B";
      const cached = entries.filter((row) => row.transfer === 0 && row.size > 0).length;
      return [
        update({
          js: bytes(".js"),
          wasm: bytes(".wasm"),
          cached: cached + " / " + entries.length,
          status: "Transferred on this page load",
        }),
        ...(children.files?.(message, state) ?? []),
      ];
    }
    default:
      return [];
  }
}
