import {
  type AppFn,
  createApp,
  type Effect,
  type Plugin,
  paintOnWrite,
  type View,
} from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { createTimePlugin } from "@pavlus/client/plugins/time";

// The template owns the page. A browser plugin can measure a node before
// patches, then work with the mounted canvas or code pane after the write.
export function mountPage<S>(
  initial: S,
  view: View<S>,
  handle: AppFn<S>,
  screen: Plugin<Effect, S>,
  ...plugins: Plugin[]
) {
  return mountComponent(
    document.body,
    initial,
    view,
    handle,
    screen,
    ...plugins,
  );
}

export function mountComponent<S>(
  mount: Element,
  initial: S,
  view: View<S>,
  handle: AppFn<S>,
  screen?: Plugin<Effect, S>,
  ...plugins: Plugin[]
) {
  const dispatch: AppFn<S> = (message, state) => {
    if (screen && message.id === "mounted")
      return [
        { plugin: screen.name, type: "mounted" },
        ...handle(message, state),
      ];
    if (message.id !== "paint") return handle(message, state);
    const { prev, next } = message.payload as { prev: S; next: S };
    const update = DomPlugin.update(view.diff(prev, next));
    if (!screen) return [update];
    return [
      { plugin: screen.name, type: "measure" },
      update,
      { plugin: screen.name, type: "painted", prev },
    ];
  };
  const component = { view, dispatch };
  const page = createApp<S>({
    mount,
    app: paintOnWrite(component),
    plugins: [
      new DomPlugin(),
      createStorePlugin(initial, { maxHistory: 0 }),
      createTimePlugin(),
      ...(screen ? [screen] : []),
      ...plugins,
    ],
  });
  if (import.meta.hot) import.meta.hot.dispose(() => page.dispose());
  return page;
}
