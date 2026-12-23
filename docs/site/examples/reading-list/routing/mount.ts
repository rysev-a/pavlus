import { createApp, paintOnWrite, type Route } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createRouterPlugin } from "@pavlus/client/plugins/router";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { Guide, type State } from "./routes.ts";

export function mountGuide(
  target: Element,
  guide: Guide,
  inspect?: (route: Route) => void,
  router = createRouterPlugin(),
) {
  return createApp<State>({
    mount: target,
    app: paintOnWrite(guide),
    plugins: {
      dom: new DomPlugin(),
      store: createStorePlugin<State>({ route: null }),
      router,
    },
    onStep(message) {
      if (message.id === "paint") {
        const { next } = message.payload as { next: State };
        if (next.route) inspect?.(next.route);
      }
    },
  });
}
