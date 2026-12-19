import "./base.css";
import { strToU8, zipSync } from "fflate";
import type { sources } from "./files.ts";
import { createApp, paintOnWrite, type Plugin } from "@pavlus/client";
import {
  DomPlugin,
  createRouterPlugin,
  createStorePlugin,
  createTimePlugin,
} from "@pavlus/client/plugins";
import { language } from "./locale.ts";
import { app, initialState } from "./app.ts";
import { rootOf, windowAt } from "./base-window.ts";
import "./kit.css";
import "../../../docs/site/frontend/navigation.css";
import "../../../docs/site/frontend/syntax.css";

const site = import.meta.env.BASE_URL;
const win = windowAt(rootOf(site) + "/ui-kit");
const preference = "pavlus.ui-kit.language";
function savedLanguage() {
  try {
    return language(localStorage.getItem(preference));
  } catch {
    return "en";
  }
}
const browser: Plugin = {
  name: "browser",
  handle(effect, { dispatch }) {
    if (effect.type === "route" || effect.type === "language") {
      document.title = String(effect.title);
      document.documentElement.lang = String(effect.lang);
      document
        .querySelector("meta[name=description]")
        ?.setAttribute("content", String(effect.description));
      if (effect.type === "route") window.scrollTo(0, 0);
      else {
        try {
          localStorage.setItem(preference, String(effect.lang));
        } catch {
          /* Still switch languages when storage is disabled. */
        }
      }
    } else if (effect.type === "download") {
      const files = effect.files as ReturnType<typeof sources>;
      const zip = zipSync(
        Object.fromEntries(
          files.map(({ path, text }) => [path, strToU8(text)]),
        ),
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([zip], { type: "application/zip" }),
      );
      link.download = "pavlus-" + effect.name + ".zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } else if (effect.type === "copy") {
      const report = (payload: string) => dispatch({ id: "copied", payload });
      if (!navigator.clipboard) return report("manual");
      navigator.clipboard.writeText(String(effect.text)).then(
        () => report("copied"),
        () => report("manual"),
      );
    }
  },
};
const page = createApp({
  mount: "#app",
  app: paintOnWrite(app),
  plugins: [
    new DomPlugin(),
    createStorePlugin(
      initialState(site, win.location.pathname, savedLanguage()),
      {
        maxHistory: 0,
      },
    ),
    createRouterPlugin({ window: win }),
    createTimePlugin(),
    browser,
  ],
});
if (import.meta.hot) import.meta.hot.dispose(() => page.dispose());
