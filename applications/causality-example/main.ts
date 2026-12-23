import { createApp, type Message, type Effect } from "@pavlus/client";
import { DomPlugin as dom } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import {
  createHttpPlugin,
  httpEffector as http,
} from "@pavlus/client/plugins/http";
import {
  createTimePlugin,
  timeEffector as time,
} from "@pavlus/client/plugins/time";
import { createWsPlugin, wsEffector as ws } from "@pavlus/client/plugins/ws";
import { withDevTools } from "../../framework/debug-panel/agent/pavlus-debug-agent.ts";
import product from "./product.pavlus";
import editor from "./editor.pavlus";

const initial = {
  name: "Field One",
  draft: "",
  category: "",
  stock: 12,
  connected: false,
  status: "Edit the camera or add a unit to trace a stock update.",
};
type State = typeof initial;
const paint = (patch: Partial<State>) =>
  store.merge(patch, { onSuccess: "paint" });

// The application only knows its domain. All trace links are captured by plugins.
export function inventory(
  { id, event, payload }: Message,
  state: State,
): Effect[] {
  switch (id) {
    case "init":
      return [
        dom.mount("#product", product),
        ws.connect({
          id: "live",
          url: String(payload),
          onOpen: "connected",
          onClose: "offline",
        }),
      ];
    case "connected":
      return [
        ws.subscribe({ topic: "stock", onMessage: "stockChanged" }),
        paint({ connected: true }),
      ];
    case "restock":
      return [ws.send("live", { type: "restock" })];
    case "stockChanged":
      return [
        paint({
          stock: Number(payload),
          status: "Stock updated by WebSocket.",
        }),
      ];
    case "offline":
      return [paint({ connected: false, status: "Stock feed disconnected." })];
    case "edit":
      return [
        http.request({
          id: "product",
          url: "/api/products/7",
          onSuccess: "loaded",
          onError: "failed",
        }),
      ];
    case "failed":
      return [paint({ status: "Product request failed. Try again." })];
    case "loaded":
      return [
        store.merge({
          category: (payload as { data: { category: string } }).data.category,
          draft: state.name,
        }),
        dom.mount("#editor", editor, { onMounted: "editor.mounted" }),
      ];
    case "editor.mounted":
      return [dom.focus("#name"), time.setTimeout("hint", 650, "hint")];
    case "hint":
      return [
        paint({
          status:
            "Select editor.mounted and choose Isolate flow to trace the click and timer.",
        }),
      ];
    case "rename":
      return [store.set("draft", event?.value ?? "")];
    case "save":
    case "cancel":
      return [
        time.cancel("hint"),
        dom.unmount("#editor"),
        paint(
          id === "save"
            ? {
                name: state.draft.trim() || state.name,
                status: "Name saved in this tab.",
              }
            : { status: "Edit cancelled." },
        ),
      ];
    case "paint": {
      const { prev, next } = payload as { prev: State; next: State };
      return [dom.update(product.diff(prev, next), "#product")];
    }
    default:
      return [];
  }
}

// The same debug agent serves the extension and the local, same-origin panel.
const frame = document.querySelector("iframe")!;
window.addEventListener("message", (e) => {
  if (
    e.source === window &&
    e.origin === location.origin &&
    e.data?.source === "__pavlus_agent__"
  )
    frame.contentWindow?.postMessage(e.data, location.origin);
});
// This loopback demo always has an embedded panel. Only development builds
// also record state reads and writes.
const start = withDevTools(createApp, { enabled: true, name: "Inventory" });
const plugins = {
  store: createStorePlugin(initial),
  dom: new dom(),
  http: createHttpPlugin(),
  ws: createWsPlugin(),
  time: createTimePlugin(),
};
const app = start<State>({
  app: inventory,
  plugins,
  init: { id: "init", payload: "ws://" + location.host + "/inventory" },
});
frame.src = "/panel.html?embed";
window.addEventListener("pagehide", () => app.dispose(), { once: true });
