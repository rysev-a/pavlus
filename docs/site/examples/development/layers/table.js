// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function row(data) {
  return element("tr", [
    element("td", [data["name"]]),
    element("td", [data["price"]]),
    element("td", [data["stock"]])
  ]);
}

export function template(data) {
  return [
    element("table", [
      element("thead", [
        element("tr", [
          element("th", ["Name"]),
          element("th", ["Price"]),
          element("th", ["Stock"])
        ])
      ]),
      element("tbody", [...data["products"].map(row)])
    ]),
    element("button", ["Load"], {"type": "button"}, {"click": { id: "load" }})
  ];
}
