import { documentLink } from "../frontend/paths.ts";
import { readFileSync } from "node:fs";
import { parse, serialize } from "parse5";
import { compileToView } from "@pavlus/client/compiler";
import { toHtml } from "@pavlus/client";
import { languages, prefix } from "./site.mjs";
import { translate, excluded, attributes } from "../frontend/localize.ts";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const template = (name) => compileToView(read("frontend/" + name + ".pavlus"));
const seo = template("seo");
const picker = template("language");
const styles = read("frontend/language.css");
import ru from "../locales/ru.json" with { type: "json" };
const dictionaries = { ru };

export function labelsScript(lang) {
  return `window.pavlusLabels=${JSON.stringify(dictionaries[lang])};`;
}

function localize(source, dictionary, root, file) {
  const document = parse(source, { scriptingEnabled: false });
  const skip = excluded.split(",");
  function visit(node) {
    if (node.nodeName === "#text") {
      if (dictionary) node.value = translate(node.value, dictionary);
      return;
    }
    if (skip.includes(node.tagName)) return;
    for (const attr of node.attrs ?? []) {
      if (
        attr.name === "class" &&
        attr.value.split(/\s+/).some((c) => skip.includes("." + c))
      )
        return;
      if (attr.name === "translate" && attr.value === "no") return;
      if (
        (node.tagName === "a" && attr.name === "href") ||
        (node.tagName === "iframe" && attr.name === "src")
      )
        attr.value = documentLink(attr.value, file, root);
      if (!dictionary) continue;
      if (
        attributes.includes(attr.name) ||
        (node.tagName === "meta" &&
          attr.name === "content" &&
          node.attrs.some(
            (a) => a.name === "name" && a.value === "description",
          ))
      )
        attr.value = translate(attr.value, dictionary);
    }
    node.childNodes?.forEach(visit);
  }
  visit(document);
  return serialize(document, { scriptingEnabled: false });
}

export function documentPage(source, target, base, origin) {
  const { lang, path, kit } = target;
  // The catalog API is shared by all languages, including on project sites.
  source = source.replaceAll('data-url="/api/', 'data-url="' + base + 'api/');
  if (target.catalog) {
    const root = base + prefix(lang);
    const html = localize(source, dictionaries[lang], root, "catalog.html")
      .replace('<html lang="en"', `<html lang="${lang}"`)
      .replace(/<base href="\/(?:app\/)?">/, `<base href="${root}${target.folder}">`);
    return lang === "en" ? html : html.replace(
      "<body>", `<body><script src="${base}docs/labels-${lang}.js"></script>`,
    );
  }
  const list = Object.entries(languages).map(([id, name]) => {
    const href = base + prefix(id) + path;
    return {
      lang: id,
      name,
      short: id.toUpperCase(),
      href,
      url: new URL(href, origin).href,
      current: id === lang ? "page" : null,
    };
  });
  const canonical = list.find((x) => x.lang === lang).url;
  const head = toHtml(
    seo.render({
      canonical,
      alternatives: [...list, { lang: "x-default", url: list[0].url }],
    }),
  );
  let html = source.replace('<html lang="en"', `<html lang="${lang}"`);
  if (!kit) {
    html = localize(html, dictionaries[lang], base + prefix(lang), target.page)
      .replace(
        /<body\b/,
        () =>
          `<body data-page="${target.page}" data-root="${base + prefix(lang)}"`,
      )
      .replaceAll("./pavlus-assets/", base + "docs/pavlus-assets/")
      .replace(
        /(href|src)="devtools\/panel\.html/g,
        `$1="${base}docs/devtools/panel`,
      )
      .replace(/(href|src)="devtools\//g, `$1="${base}docs/devtools/`);
    if (lang !== "en") {
      html = html.replace(
        /<body[^>]*>/,
        (tag) => tag + `<script src="${base}docs/labels-${lang}.js"></script>`,
      );
    }
    const label = { en: "Language", ru: "Язык" }[lang];
    const menu = toHtml(picker.render({ label, languages: list }));
    html = html.replace(
      /(<nav id="site-links"[\s\S]*?<\/nav>)/,
      (nav) => nav + menu,
    );
    html = html.replace(
      "</title>",
      () => "</title><style>" + styles + "</style>",
    );
    if (!html.includes("</body>")) html += "</body></html>";
  }
  return html.replace("</title>", () => "</title>" + head);
}

export function kitPage(source, target, base, origin, renderKit) {
  const { title, description, body, status } = renderKit(
    base,
    target.kit,
    target.lang,
  );
  const escape = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;");
  const page = source
    .replace(
      /<title>.*?<\/title>/,
      () => "<title>" + escape(title) + "</title>",
    )
    .replace(
      /name="description"\s+content="[^"]*"/,
      () => `name="description" content="${escape(description)}"`,
    )
    .replace('<div id="app"></div>', () => '<div id="app">' + body + "</div>");
  return { status, html: documentPage(page, target, base, origin) };
}
