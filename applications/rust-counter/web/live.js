import { startLive } from "@pavlus/client/live";

startLive({
  async preview() {
    const { loadPreview } = await import("./preview.js");
    return { default: await loadPreview() };
  },
});
