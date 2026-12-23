import {
  type AppFn,
  createApp,
  renderToString,
  type Effect,
  type Plugin,
  type PluginMap,
  type EngineHandle,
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
  screen: [string, Plugin<Effect>],
  plugins: PluginMap = {},
) {
  // The build window only needs the pure initial view. Skip listeners,
  // timers and layout measurements until hydration in a real browser.
  const snapshot = (
    window as Window & { renderLesson?: (html: string) => void }
  ).renderLesson;
  if (snapshot) return snapshot(renderToString(view, initial));
  return mountComponent(document.body, initial, view, handle, screen, plugins);
}

export function mountComponent<S>(
  mount: Element,
  initial: S,
  view: View<S>,
  handle: AppFn<S>,
  screen?: [string, Plugin<Effect>],
  plugins: PluginMap = {},
): EngineHandle {
  const dispatch: AppFn<S> = (message, state) => {
    if (screen && message.id === "mounted")
      return [
        { plugin: screen[0], type: "mounted", next: state },
        ...handle(message, state),
      ];
    if (message.id !== "paint") return handle(message, state);
    const { prev, next } = message.payload as { prev: S; next: S };
    const update = DomPlugin.update(view.diff(prev, next));
    if (!screen) return [update];
    return [
      { plugin: screen[0], type: "measure" },
      update,
      { plugin: screen[0], type: "painted", prev, next },
    ];
  };
  const component = { view: localizedView(view), dispatch };
  const page = createApp<S>({
    mount,
    app: paintOnWrite(component),
    plugins: {
      dom: new DomPlugin(),
      store: createStorePlugin(initial, { maxHistory: 0 }),
      time: createTimePlugin(),
      ...(screen && { [screen[0]]: screen[1] }),
      ...plugins,
    },
  });
  if (import.meta.hot) import.meta.hot.dispose(() => page.dispose());
  return page;
}

// Use the server's labels when adopting existing text nodes. Leave code,
// event payloads and application state untouched.
export function localizedView<S>(view: View<S>): View<S> {
  const label = (window as Window & { pavlusLabel?: (s: string) => string })
    .pavlusLabel;
  if (!label) return view;
  type Nodes = ReturnType<View<S>["render"]>;
  function localize(nodes: Nodes): Nodes {
    return nodes.map((node) => {
      if (node.t === "text") return { ...node, text: label!(node.text) };
      if (
        node.t !== "el" ||
        /^(pre|code|textarea|kbd|samp)$/.test(node.tag) ||
        /(^| )(hl|line)( |$)/.test(node.attrs.class ?? "") ||
        node.attrs.translate === "no"
      )
        return node;
      return { ...node, children: localize(node.children) };
    });
  }
  return {
    ...view,
    render: (...args) => localize(view.render(...args)),
  };
}
