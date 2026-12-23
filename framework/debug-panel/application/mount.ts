import { createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createSvgPlugin,
  svgEffector as svg,
} from "@pavlus/client/plugins/svg";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { createTimePlugin } from "@pavlus/client/plugins/time";
import { panel, diagram } from "./app.ts";
import { present } from "./present.ts";
import { initial, type State } from "./model.ts";
import { createBridge, createPanelIO } from "./bridge.ts";
import { createCamera } from "./camera.ts";
import view from "./panel.pavlus";

export function mountPanel() {
  const state = initial();
  const store = createStorePlugin(state, { maxHistory: 0 });
  const app = createApp<State>({
    app: panel,
    plugins: {
      store,
      dom: new DomPlugin(),
      svg: createSvgPlugin(),
      time: createTimePlugin(),
      bridge: createBridge(store.getState),
      panel: createPanelIO(),
      camera: createCamera(store.getState),
    },
  });
  app.perform(
    DomPlugin.mount("#panel", {
      ...view,
      render: () => view.render(present(state)),
    }),
  );
  app.perform(svg.mount("#diagram", diagram(state)));
  app.perform({ plugin: "camera", type: "listen" });
  app.perform({ plugin: "bridge", type: "connect" });
  window.addEventListener("pagehide", () => app.dispose(), { once: true });
  return app;
}
