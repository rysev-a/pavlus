import { renderToString } from "@pavlus/client";
import { app, initialState, pageDetails } from "./app.ts";
import { route, catalog, sections } from "./catalog.ts";
import type { Language } from "./locale.ts";

export const paths = [...sections, ...catalog].map((entry) => entry.path);
export function renderKit(site: string, path: string, lang: Language) {
  const state = initialState(site, path, lang);
  const { title, description } = pageDetails(path, lang, "route");
  return {
    title,
    description,
    body: renderToString(app.view, state),
    status: route(path).section ? 200 : 404,
  };
}

// Vite injects development styles from JavaScript. Supply the same CSS to
// readers with scripting disabled. Production already links the CSS bundle.
export const styles = [
  ...Object.values(
    import.meta.glob<string>(
      "./{base,elements/*,blocks/*,templates/*,kit}.css",
      { eager: true, query: "?inline", import: "default" },
    ),
  ),
  ...Object.values(
    import.meta.glob<string>(
      "../../../docs/site/frontend/{navigation,syntax}.css",
      { eager: true, query: "?inline", import: "default" },
    ),
  ),
].join("\n");
