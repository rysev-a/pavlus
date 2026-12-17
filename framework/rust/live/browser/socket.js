let ws,
  delay = 300;
function connect() {
  const socket = (ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/live"));
  socket.binaryType = "arraybuffer";
  socket.onopen = () =>
    socket.send(
      JSON.stringify({
        id: "join",
        url: location.pathname + location.search,
        build: page.dataset.build,
        snapshot: client ? null : initial.dataset.snapshot,
        have: [...cache.keys()],
      }),
    );
  const read = reader();
  let queue = Promise.resolve();
  socket.onmessage = ({ data }) => {
    queue = queue
      .then(async () => {
        if (socket !== ws) return;
        const frame = await read(data, (reply) => {
          if (socket === ws) client.receive(reply);
        });
        if (!frame || socket !== ws) return;
        if (frame.reload) return location.reload();
        if (!client) {
          client = cache.get("session.js")({
            root: document.getElementById("app"),
            state: JSON.parse(initial.textContent),
            modules: cache,
            send: (msg) => ws.send(JSON.stringify(msg)),
          });
          initial.remove();
          initial = null;
        }
        client.receive(frame);
        page.dataset.status = "live";
        delay = 300;
      })
      .catch((error) => {
        if (socket !== ws) return;
        console.error(error);
        client?.disconnect();
        ws = null;
        socket.close();
        page.dataset.status = "error";
        document.getElementById("notice").textContent =
          "Could not load this view. Reload to retry.";
      });
  };
  socket.onclose = () => {
    if (socket !== ws) return;
    ws = null;
    page.dataset.status = "offline";
    client?.disconnect();
    setTimeout(connect, delay);
    delay = Math.min(delay * 2, 8000);
  };
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
connect();
