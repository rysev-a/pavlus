import { createApp, type Message } from "@pavlus/client";
import { DomPlugin, createStorePlugin } from "@pavlus/client/plugins";
import view from "./studio.pavlus";
import { icons } from "./icons.ts";
import { edit, initial, type Editor } from "./editor.ts";
import { present } from "./present.ts";
import { browser, restore } from "./browser.ts";
import "./style.css";

icons();
const component = {
  view: { ...view, render: (s: Editor) => view.render(present(s)) },
  dispatch(msg: Message, s: Editor) {
    if (msg.id === "paint") {
      const { prev, next } = msg.payload as { prev: Editor; next: Editor };
      return [DomPlugin.update(view.diff(present(prev), present(next)))];
    }
    return edit(msg, s);
  },
};
const store = createStorePlugin(initial(restore()), { maxHistory: 0 });
const app = createApp<Editor>({
  mount: "#studio",
  app: component,
  plugins: { store, dom: new DomPlugin(), studio: browser(store.getState) },
});
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());
