import "./base.css";
import "../../../docs/site/frontend/site.ts";
import { routerEffector as router } from "@pavlus/client/plugins/router";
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
import "../../../docs/site/frontend/language.css";
import "../../../docs/site/frontend/syntax.css";

const base = import.meta.env.BASE_URL;
const locale = () =>
  language(location.pathname.slice(base.length).match(/^(ru)\//)?.[1]);
const site = (lang: string) => base + (lang === "en" ? "" : lang + "/");
const win = windowAt(() => rootOf(site(locale())) + "/ui-kit");
const browser: Plugin = {
  handle(effect, dispatch) {
    if (effect.type === "route" || effect.type === "language") {
      document.title = String(effect.title);
      document.documentElement.lang = String(effect.lang);
      document
        .querySelector("meta[name=description]")
        ?.setAttribute("content", String(effect.description));
      const path = location.pathname.slice(site(locale()).length);
      const lang = String(effect.lang);
      if (effect.type === "route") window.scrollTo(0, 0);
      if (locale() !== lang)
        dispatch({
          id: "site.replace",
          payload: new URL(
            site(lang) + path + location.search + location.hash,
            location.href,
          ).href,
        });
      for (const link of document.querySelectorAll<HTMLLinkElement>(
        "link[hreflang],link[rel=canonical]",
      ))
        link.href = site(language(link.hreflang || lang)) + path;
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
// Pages uses the UI kit shell for unknown URLs. Hand a deep link back to
// the exercise before mounting the kit, preserving the original address.
const docs = site(locale()) + "docs/";
const lesson = docs + "guide/routing";
const fallback =
  location.pathname === lesson || location.pathname.startsWith(lesson + "/");
const page = fallback
  ? createApp({
      init: { id: "restore" },
      app: ({ id }) =>
        id === "restore"
          ? [
              router.navigate(
                docs +
                  "routing#" +
                  (location.pathname.slice(lesson.length) || "/") +
                  location.search +
                  location.hash,
                { replace: true },
              ),
            ]
          : [],
      plugins: { router: createRouterPlugin({ navigation: "document" }) },
    })
  : createApp({
      mount: "#app",
      app: paintOnWrite(app),
      plugins: {
        dom: new DomPlugin(),
        store: createStorePlugin(
          initialState(base, win.location.pathname, locale()),
          {
            maxHistory: 0,
          },
        ),
        router: createRouterPlugin({ window: win }),
        time: createTimePlugin(),
        browser,
      },
    });
if (import.meta.hot) import.meta.hot.dispose(() => page.dispose());
