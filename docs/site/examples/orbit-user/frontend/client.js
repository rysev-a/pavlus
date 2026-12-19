import { startLive } from "/live.js";

// The Live client reads the form, sends createUser over /live,
// then applies the server's reply to the users region.
startLive({
  workshop: async () => ({ default: workshop }),
});

// The server asks for a paint after delivering a new list.
// Only the request ID crosses the iframe boundary.
function workshop() {
  return {
    name: "workshop",
    handle(effect) {
      if (effect.type !== "paint" || window.parent === window) return;
      const request = document.querySelector("#users ul")?.dataset.request;
      if (request)
        window.parent.postMessage({ request }, "http://localhost:5198");
    },
  };
}
