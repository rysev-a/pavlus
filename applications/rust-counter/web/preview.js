export async function loadPreview() {
  const bytes = await new Promise((resolve, reject) => {
    const socket = new WebSocket("ws://" + location.host + "/preview");
    socket.binaryType = "arraybuffer";
    socket.onmessage = ({ data }) => resolve(data);
    socket.onclose = socket.onerror = reject;
  });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest).join() !== PREVIEW_DIGEST)
    throw Error("Unexpected preview build");
  const trace = document.getElementById("trace");
  const { instance } = await WebAssembly.instantiate(bytes, {
    env: {
      paint(ptr, length) {
        const view = new Uint8Array(instance.exports.memory.buffer, ptr, length);
        trace.innerHTML = new TextDecoder().decode(view);
      },
    },
  });
  const slider = document.getElementById("delta");
  const count = document.getElementById("count");
  const draw = () =>
    instance.exports.preview(Number(count.value), Number(slider.value));
  // Follow the existing text anchor, including when /live reconnects.
  const changes = new MutationObserver(draw);
  return () => ({
    name: "preview",
    init() {
      document.getElementById("start").hidden = true;
      document.getElementById("sandbox").hidden = false;
      slider.addEventListener("input", draw);
      changes.observe(count, { subtree: true, characterData: true });
    },
    handle: draw,
    dispose() {
      changes.disconnect();
      slider.removeEventListener("input", draw);
    },
  });
}
