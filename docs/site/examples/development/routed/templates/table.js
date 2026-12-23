// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function render0(data) {
  return element("th", [data["label"]]);
}

export function render1(data) {
  return element("td", [data["value"]]);
}

export function row(data) {
  return element("tr", [
    ...data["cells"].map(render1),
    ...(data["admin"] ? [element("td", [
      element("button", [], {"class": "edit", "type": "button", "aria-label": "Edit", "title": "Edit"}, {"click": { id: "edit", payload: data["index"] }}),
      element("button", [], {"class": "remove", "type": "button", "aria-label": "Remove", "title": "Remove"}, {"click": { id: "remove", payload: data["index"] }})
    ], {"class": "actions"})] : [])
  ]);
}

export function template(data) {
  return [
    element("table", [
      element("thead", [
        element("tr", [
          ...data["columns"].map(render0),
          ...(data["admin"] ? [element("th", ["Actions"], {"class": "actions"})] : [])
        ])
      ]),
      element("tbody", [
        ...data["rows"].map(row),
        ...(data["empty"] ? [element("tr", [element("td", ["No records"], {"colspan": data["columnCount"]})])] : [])
      ])
    ])
  ];
}
