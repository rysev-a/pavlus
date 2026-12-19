import { createApp } from "@pavlus/client";
import {
  createRouterPlugin,
  type Location,
  routerEffector as router,
} from "@pavlus/client/plugins/router";

// Each top-level link opens a standalone document. Within it, sidebar links,
// the mobile picker and browser history all select the same section.
export function sectionRouter(show: (hash: string, initial: boolean) => void) {
  let initial = true;
  const app = createApp({
    init: { id: "listen" },
    app({ id, payload }) {
      if (id === "listen") return [router.listen("route")];
      if (id === "route")
        return [
          {
            plugin: "sections",
            type: "show",
            hash: (payload as Location).hash,
          },
        ];
      return [];
    },
    plugins: [
      createRouterPlugin(),
      {
        name: "sections",
        handle(effect) {
          show(String(effect.hash), initial);
          initial = false;
        },
      },
    ],
  });
  if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());
  return (id: string) => app.perform(router.navigate("#" + id));
}
