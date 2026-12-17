export default function files({ entries }) {
  const size = (n) => n.toLocaleString("en-US") + " B";
  const files = entries.map((row) => ({
    name: row.name,
    size: size(row.size),
    transfer: row.size && !row.transfer ? "Cached" : size(row.transfer),
  }));
  return [
    {
      plugin: "store",
      type: "apply",
      changes: { set: { open: true, files }, remove: [], splice: [] },
    },
  ];
}
