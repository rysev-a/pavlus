import { namespace, type Message, type Effect, viewOf } from "@pavlus/client";
import {
  DomPlugin,
  routerEffector as router,
  storeEffector as store,
  timeEffector as time,
} from "@pavlus/client/plugins";
import { navigationFor } from "../../../docs/site/frontend/navigation.ts";
import { catalog, route, sections } from "./catalog.ts";
import { codeFor, sources } from "./files.ts";
import {
  copy,
  demoLabels,
  describe,
  language,
  languages,
  type Language,
} from "./locale.ts";
import template from "./app.pavlus";

export function initialState(
  site: string,
  path: string,
  lang: Language = "en",
) {
  return {
    site,
    path,
    lang,
    query: "",
    file: 0,
    copy: "copy" as "copy" | "copied" | "manual",
    demos: Object.fromEntries(catalog.map((e) => [e.slug, e.demo.initial])),
  };
}
type State = ReturnType<typeof initialState>;
const children = catalog.map(({ slug, demo }) =>
  namespace(slug, demo, { key: slug }),
);
const examples = namespace<State>(
  "demo",
  (msg, state) => children.flatMap((child) => child(msg, state)),
  { key: "demos" },
);

function normalize(value: string) {
  return value.toLowerCase().trim().normalize("NFD").replace(/\p{M}/gu, "");
}

export function pageDetails(
  path: string,
  lang: Language,
  type: "language" | "route",
) {
  const { current, section } = route(path);
  const text = copy[lang];
  const example = current && describe(current, lang);
  const title =
    example?.title ?? (section ? text[section.id].title : text.missing);
  return {
    plugin: "browser",
    type,
    lang,
    title: title + " · " + text.kit + " · Pavlus",
    description: example?.description ?? text.intro,
  };
}

export function select(state: State) {
  const { section, current } = route(state.path);
  const { lang } = state;
  const text = copy[lang];
  const labels = demoLabels[lang];
  const site = state.site + (lang === "en" ? "" : lang + "/");
  const root = site + "ui-kit";
  const search = normalize(state.query);
  const items = current
    ? [current]
    : catalog.filter(
        (e) =>
          e.section === section?.id &&
          (!search ||
            [e.title, describe(e, lang).title].some((title) =>
              normalize(title).includes(search),
            )),
      );
  const nav = navigationFor("ui-kit", site);
  const navLabels: Record<string, string> = {
    Guides: text.guides,
    Docs: text.docs,
    "UI kit": text.kit,
  };
  const code = current ? codeFor(current, state.file, labels) : null;
  return {
    text,
    siteNav: {
      ...nav,
      homeLabel: text.home,
      links: nav.links.map((link) => ({
        ...link,
        label: navLabels[link.label] ?? link.label,
      })),
      languageLabel: text.language,
      languages: Object.entries(languages).map(([id, name]) => ({
        id,
        name,
        short: id.toUpperCase(),
        selected: String(id === lang),
      })),
    },
    sections: sections.map((s) => ({
      ...s,
      title: text[s.id].title,
      elements: s.id === "elements",
      blocks: s.id === "blocks",
      href: root + s.path,
      current: s.id === section?.id ? "page" : null,
      total: catalog.filter((e) => e.section === s.id).length,
    })),
    section: section && { ...section, ...text[section.id] },
    back: root + (section?.path ?? "/"),
    home: root + "/",
    current: current && describe(current, lang),
    placeholder: section && text[section.id].placeholder,
    query: state.query,
    empty: items.length === 0,
    items: items.map((e) => ({
      slug: e.slug,
      title: describe(e, lang).title,
      path: e.path,
      href: root + e.path,
      view: e.demo.view,
      data: e.demo.present
        ? e.demo.present(state.demos[e.slug], labels)
        : { ...state.demos[e.slug], text: labels[e.slug] },
    })),
    code,
    instructions:
      code && text.instructions.replace("{count}", String(code.count)),
    copy: text[state.copy],
  };
}

const view = viewOf(template, { select })!;
export function dispatch(message: Message, state: State): Effect[] {
  const { id, event, payload } = message;
  switch (id) {
    case "mounted":
      return [router.listen("route")];
    case "route": {
      const { path } = payload as { path: string };
      return [
        store.merge({ path, file: 0, query: "", copy: "copy" }),
        pageDetails(path, state.lang, "route"),
      ];
    }
    case "site.replace":
      return [router.navigate(String(payload), { replace: true })];
    case "site.language": {
      const lang = language(payload);
      if (lang === state.lang) return [];
      return [
        store.merge({ lang, copy: "copy" }),
        pageDetails(state.path, lang, "language"),
      ];
    }
    case "go":
      return [router.navigate(String(payload))];
    case "filter":
      return [store.set("query", String(event?.value ?? ""))];
    case "clear":
      return [store.set("query", "")];
    case "file":
    case "related":
      return [
        store.merge({
          file: Number(id === "file" ? payload : event?.value),
          copy: "copy",
        }),
      ];
    case "copy":
    case "download": {
      const { current } = route(state.path);
      if (!current) return [];
      const files = sources(current, demoLabels[state.lang]);
      if (id === "download")
        return [
          { plugin: "browser", type: "download", name: current.slug, files },
        ];
      return [
        { plugin: "browser", type: "copy", text: files[state.file].text },
      ];
    }
    case "copied":
      return [
        store.set("copy", payload),
        time.setTimeout("feedback", 1600, "ready"),
      ];
    case "ready":
      return [store.set("copy", "copy")];
    case "reset": {
      const { current } = route(state.path);
      return current
        ? [store.set(["demos", current.slug], current.demo.initial)]
        : [];
    }
    case "paint": {
      const { prev, next } = payload as { prev: State; next: State };
      return [DomPlugin.update(view.diff(prev, next))];
    }
    default:
      return examples(message, state);
  }
}
export const app = { view, dispatch };
