// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function render0(data) {
  return element("button", [data["label"]], {"type": "button"}, {"click": { id: "choose", payload: data["email"] }});
}

export function template(data) {
  return [
    element("div", [
      element("label", [data["title"]], {"for": data["inputId"]}),
      element("input", [], {"id": data["inputId"], "type": "email", "autocomplete": "off", "placeholder": "maya@example.org"}, {"input": { id: "input" }}),
      element("div", [...data["samples"].map(render0)], {"class": "samples"}),
      element("output", [data["idle"]], {"for": data["inputId"], "aria-live": "polite"}),
      ...(data["counter"] ? [element("div", [
        element("span", [data["counter"]]),
        element("strong", ["0"], {"class": "completed"})
      ], {"class": "search-count"})] : [])
    ], {"class": "search-fields"}),
    element("ol", [])
  ];
}
