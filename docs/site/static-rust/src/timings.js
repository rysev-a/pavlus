export default function timings() {
  let dispatch;
  return {
    name: "timings",
    init(ctx) {
      dispatch = ctx.dispatch;
    },
    handle({ type }) {
      if (type === "reload") return location.reload();
      if (type !== "measure") return;
      const entries = [];
      for (const resource of performance.getEntriesByType("resource")) {
        const match = new URL(resource.name).pathname.match(/\/pavlus-assets\/[0-9a-f]{64}-(.+)$/);
        // The separate snapshot benchmark shares this static asset directory.
        if (match && !match[1].startsWith("snapshot."))
          entries.push({
            name: match[1],
            size: resource.encodedBodySize,
            transfer: resource.transferSize,
          });
      }
      dispatch({ id: "measured", entries });
    },
  };
}
