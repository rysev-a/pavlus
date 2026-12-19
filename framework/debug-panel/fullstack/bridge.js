// Feed the same agent protocol to the dock and the installed extension.
const panel = document.querySelector("iframe");
const token = location.hash.slice(1);
let stream,
  queue = [],
  timer;
function post(message) {
  window.postMessage(message, location.origin);
  panel.contentWindow.postMessage(message, location.origin);
}
function flush() {
  if (queue.length) post({ source: "__pavlus_agent__", batch: queue });
  queue = [];
  timer = undefined;
}
async function connect() {
  stream?.abort();
  clearTimeout(timer);
  queue = [];
  timer = undefined;
  const controller = (stream = new AbortController());
  try {
    const response = await fetch("/trace", {
      headers: { Authorization: "Bearer " + token },
      signal: controller.signal,
    });
    if (!response.ok) {
      document.body.textContent =
        "Open the private DevTools link printed by the development server.";
      return;
    }
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "";
    while (!controller.signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const msg = JSON.parse(line);
        if (msg.type === "hello") post(msg);
        else {
          queue.push(...msg.batch);
          timer ??= setTimeout(flush, 50);
        }
      }
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    console.warn("Pavlus trace disconnected", error);
  }
  if (stream === controller)
    setTimeout(() => {
      if (stream === controller) connect();
    }, 1000);
}
window.addEventListener("message", (e) => {
  if (
    e.origin !== location.origin ||
    (e.source !== window && e.source !== panel.contentWindow)
  )
    return;
  if (e.data?.source === "__pavlus_panel__" && e.data.cmd === "hello")
    connect();
});
