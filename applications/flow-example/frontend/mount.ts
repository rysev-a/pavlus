import { createApp, type Effect, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { Projects, type State } from "./Projects.ts";
import view from "./projects.pavlus";

export function mountProjects(
  target: Element,
  onStep?: (msg: Message, effects: Effect[]) => void,
  fetcher = fetch,
) {
  return createApp<State>({
    mount: target,
    app: new Projects(view),
    onStep,
    plugins: {
      dom: new DomPlugin(),
      store: createStorePlugin<State>({ projects: [] }),
      http: createHttpPlugin({ fetch: fetcher }),
    },
  });
}
