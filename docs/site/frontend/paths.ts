// The disk export keeps relative filenames. The web site uses the same
// documents at extensionless routes, including nested compiler lessons.
export function documentPath(file: string) {
  if (file === "docs.html" || file === "index.html") return "docs";
  return "docs/" + file.replace(/(?:\/index)?\.html$/, "");
}

export function documentLink(href: string, file: string, root: string) {
  if (!href || /^[#?\/]|^[a-z]+:/i.test(href)) return href;
  const url = new URL(href, "https://site.invalid/docs/" + file);
  if (url.pathname.startsWith("/ui-kit") || /^\/(?:app|market|admin)\//.test(url.pathname))
    return root + url.pathname.slice(1) + url.search + url.hash;
  if (
    !url.pathname.startsWith("/docs/") ||
    !url.pathname.endsWith(".html") ||
    url.pathname.startsWith("/docs/devtools/")
  )
    return href;
  return root + documentPath(url.pathname.slice(6)) + url.search + url.hash;
}
