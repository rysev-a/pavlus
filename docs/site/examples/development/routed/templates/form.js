// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function template(data) {
  return [
    element("form", [
      element("input", [], {"type": "hidden", "name": "index", "value": data["index"]}),
      element("label", [
        "Name",
        element("input", [], {"name": "name", "value": data["name"], "required": ""})
      ]),
      ...(data["products"] ? [element("label", [
        "Price",
        element("input", [], {"type": "number", "name": "price", "value": data["price"], "min": "0", "step": "0.01", "required": ""})
      ])] : []),
      ...(data["products"] ? [element("label", [
        "Stock",
        element("input", [], {"type": "number", "name": "stock", "value": data["stock"], "min": "0", "step": "1", "required": ""})
      ])] : []),
      ...(data["shops"] ? [element("label", [
        "City",
        element("input", [], {"name": "city", "value": data["city"], "required": ""})
      ])] : []),
      ...(data["shops"] ? [element("label", [
        "Email",
        element("input", [], {"type": "email", "name": "email", "value": data["email"], "required": ""})
      ])] : []),
      element("div", [
        element("button", ["Save"], {"type": "submit"}),
        element("button", ["Cancel"], {"type": "button"}, {"click": { id: "cancel" }})
      ])
    ], {}, {"submit": { id: "save" }})
  ];
}
