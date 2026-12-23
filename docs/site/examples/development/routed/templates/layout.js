// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function template(data) {
  return [
    element("div", [
      ...(data["admin"] ? [element("aside", [
        element("a", ["View site"], {"class": "view-site", "href": data["siteUrl"]}, {"click": { id: "go", payload: data["sitePath"] }}),
        element("strong", ["Administration"]),
        ...data["menu"]
      ])] : []),
      ...(data["market"] ? [...data["menu"]] : []),
      element("div", [
        element("strong", [data["title"]]),
        element("code", [data["path"]]),
        element("div", [], {"class": "records"})
      ], {"class": "sheet"})
    ], {"class": data["area"]})
  ];
}
